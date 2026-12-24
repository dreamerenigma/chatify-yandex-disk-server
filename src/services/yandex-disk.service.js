const axios = require('axios');
const YANDEX_DISK_API_URL = 'https://cloud-api.yandex.net/v1/disk';
const YANDEX_DISK_BASE_PATH = 'Programming/Projects/Chatify';

function getToken() {
  const token = process.env.YANDEX_ACCESS_TOKEN;

  if (!token) {
    throw new Error('YANDEX_ACCESS_TOKEN is not configured');
  }

  return token;
}

function getHeaders() {
  return { Authorization: `OAuth ${getToken()}`, Accept: 'application/json' };
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function getDiskInfo() {
  const response = await axios.get(YANDEX_DISK_API_URL, { headers: getHeaders() });

  return response.data;
}

async function getUploadUrl(path, overwrite = true) {
  const response = await axios.get(`${YANDEX_DISK_API_URL}/resources/upload`, { headers: getHeaders(), params: { path, overwrite } });

  return response.data;
}

async function getDownloadUrl(path) {
  if (!path) {
    throw new Error('File path is required');
  }

  const fullPath = `${YANDEX_DISK_BASE_PATH}/${path}`;
  const url = `${YANDEX_DISK_API_URL}/resources/download`;

  const maxAttempts = 5;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const response = await axios.get(url, { headers: getHeaders(), params: { path: fullPath } });

      return response.data;
    } catch (error) {
      const status = error.response?.status;

      if (status !== 429 || attempt === maxAttempts - 1) {
        throw error;
      }

      const retryAfter = error.response?.headers?.['retry-after'];

      let delay = Number(retryAfter) * 1000;

      if (!Number.isFinite(delay) || delay <= 0) {
        const retryDate = Date.parse(retryAfter);

        delay = Number.isFinite(retryDate) ? retryDate - Date.now() : 0;
      }

      if (delay <= 0) {
        delay = Math.min(30000, 1000 * (2 ** attempt));
      }

      delay += Math.floor(Math.random() * 250);

      console.warn(`[Yandex Disk] Rate limit (429). Retry ${attempt + 1}/${maxAttempts} in ${delay}ms: ${path}`);

      await sleep(delay);
    }
  }

  throw new Error(`Failed to get download URL: ${path}`);
}

async function createFolder(path) {
  try {
    await axios.put(`${YANDEX_DISK_API_URL}/resources`, null, { headers: getHeaders(), params: { path }, });

    return true;
  } catch (error) {
    if (error.response?.status === 409) {
      return true;
    }

    throw error;
  }
}

async function ensureDirectory(path) {
  const parts = path.split('/');

  parts.pop();

  let currentPath = '';

  for (const part of parts) {
    currentPath += currentPath ? `/${part}` : part;

    try {
      await axios.put(`${YANDEX_DISK_API_URL}/resources`, null, { headers: getHeaders(), params: { path: currentPath }});

      console.log('Created Yandex Disk folder:', currentPath);
    } catch (error) {
      if (error.response?.status === 409) {
        console.log('Yandex Disk folder already exists:', currentPath);
        continue;
      }

      console.error('Failed to create Yandex Disk folder:', currentPath, error.response?.data || error.message);

      throw error;
    }
  }
}

async function uploadFile({path, buffer, contentType}) {
  if (!path) {
    throw new Error('Upload path is required');
  }

  if (!buffer || !Buffer.isBuffer(buffer)) {
    throw new Error('Upload buffer is required');
  }

  const fullPath = `${YANDEX_DISK_BASE_PATH}/${path}`;

  await ensureDirectory(fullPath);

  const uploadInfo = await getUploadUrl(fullPath, true);

  if (!uploadInfo.href) {
    throw new Error('Yandex Disk did not return upload URL');
  }

  await axios.put(uploadInfo.href, buffer, {
    headers: { 'Content-Type': contentType || 'application/octet-stream', 'Content-Length': buffer.length },
    maxBodyLength: Infinity,
    maxContentLength: Infinity,
  });

  return { path, size: buffer.length, contentType: contentType || 'application/octet-stream' };
}

async function createUploadUrl(path, overwrite = true) {
  if (!path) {
    throw new Error('Upload path is required');
  }

  const fullPath = `${YANDEX_DISK_BASE_PATH}/${path}`;

  await ensureDirectory(fullPath);

  const uploadInfo = await getUploadUrl(fullPath, overwrite);

  if (!uploadInfo.href) {
    throw new Error('Yandex Disk did not return upload URL');
  }

  return { href: uploadInfo.href, path };
}

async function deleteFile(path, permanently = false) {
  if (!path || typeof path !== 'string' || !path.trim()) {
    throw new Error('File path is required');
  }

  const fullPath = `${YANDEX_DISK_BASE_PATH}/${path}`;

  const response = await axios.delete(`${YANDEX_DISK_API_URL}/resources`, { headers: getHeaders(), params: { path: fullPath, permanently, }});

  return { path, permanently, status: response.status };
}

async function updateFile({ path, buffer, contentType }) {
  if (!path || typeof path !== 'string' || !path.trim()) {
    throw new Error('File path is required');
  }

  return uploadFile({ path, buffer, contentType });
}

async function getResource(path) {
  if (!path || typeof path !== 'string') {
    throw new Error('Resource path is required');
  }

  const fullPath = `${YANDEX_DISK_BASE_PATH}/${path}`;
  const response = await axios.get(`${YANDEX_DISK_API_URL}/resources`, { headers: getHeaders(), params: { path: fullPath } });

  return response.data;
}

async function listResources(path) {
  const items = [];
  const limit = 1000;
  let offset = 0;

  while (true) {
    const response = await axios.get(`${YANDEX_DISK_API_URL}/resources`, { headers: getHeaders(), params: { path: `${YANDEX_DISK_BASE_PATH}/${path}`, limit, offset }});
    const page = response.data._embedded?.items || [];
    items.push(...page);

    if (page.length === 0 || page.length < limit || !response.data._embedded?.next) {
      break;
    }

    offset += page.length;
  }

  return items;
}

module.exports = {
  getDiskInfo,
  getUploadUrl,
  getDownloadUrl,
  createFolder,
  ensureDirectory,
  uploadFile,
  createUploadUrl,
  deleteFile,
  updateFile,
  getResource,
  listResources,
};
