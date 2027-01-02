require('dotenv').config();

const express = require('express');
const multer = require('multer');
const { getDiskInfo, getDownloadUrl, uploadFile, createUploadUrl, deleteFile, updateFile, getResource } = require('./services/yandex-disk.service');
const stickerRoutes = require('./routes/sticker-routes');

const app = express();

app.use(express.json());

app.use('/api/stickers', stickerRoutes);

const PORT = process.env.PORT || 3000;

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 100 * 1024 * 1024 } });

app.get('/', (req, res) => {
  res.json({ success: true, service: 'chatify-yandex-disk-server', status: 'running' });
});

app.get('/health', (req, res) => {
  res.json({ success: true, status: 'ok' });
});

app.get('/api/yandex-disk/info', async (req, res) => {
  try {
    const diskInfo = await getDiskInfo();

    res.json({ success: true, data: diskInfo });
  } catch (error) {
    console.error('Yandex Disk API error:', error.response?.data || error.message);

    res.status(500).json({ success: false, message: 'Failed to get Yandex Disk information', error: error.response?.data || error.message });
  }
});

app.get('/api/yandex-disk/url', async (req, res) => {
  try {
    const path = req.query.path;

    if (!path) {
      return res.status(400).json({ success: false, message: 'Path is required' });
    }

    if (path.startsWith('/') || path.includes('..') || path.includes('\\')) {
      return res.status(400).json({ success: false, message: 'Invalid path' });
    }

    console.log('Getting Yandex Disk download URL:', path);

    const result = await getDownloadUrl(path);

    res.status(200).json({ success: true, data: { path, url: result.href } });
  } catch (error) {
    console.error('Yandex Disk download URL error:', error.response?.data || error.message);

    res.status(500).json({ success: false, message: 'Failed to get Yandex Disk download URL', error: error.response?.data || error.message });
  }
});

app.get('/api/yandex-disk/size', async (req, res) => {
  const { path } = req.query;

  try {
    if (typeof path !== 'string' || !path.trim() || path.startsWith('/') || path.includes('..') || path.includes('\\')) {
      return res.status(400).json({ success: false, message: 'Invalid path' });
    }

    const resource = await getResource(path);

    if (resource.type !== 'file') {
      return res.status(400).json({ success: false, message: 'Resource is not a file',
      });
    }

    if (typeof resource.size !== 'number') {
      throw new Error(`Invalid resource size: ${resource.size}`);
    }

    return res.status(200).json({ success: true, data: { path, size: resource.size, contentType: resource.mime_type }});
  } catch (error) {
    console.error('YANDEX DISK SIZE ERROR:', { message: error.message, status: error.response?.status, data: error.response?.data, path });

    const upstreamStatus = error.response?.status;

    const status = upstreamStatus === 404 ? 404 : upstreamStatus === 429 ? 429 : 502;

    return res.status(status).json({ success: false, message: 'Failed to get file size' });
  }
});

app.post('/api/yandex-disk/upload-url', async (req, res) => {
  try {
    const { path } = req.body;

    if (!path) {
      return res.status(400).json({ success: false, message: 'Path is required' });
    }

    if (path.startsWith('/') || path.includes('..') || path.includes('\\')) {
      return res.status(400).json({ success: false, message: 'Invalid path' });
    }

    console.log('Creating Yandex Disk upload URL:', path);

    const result = await createUploadUrl(path, true);

    console.log('Yandex Disk upload URL created:', path);

    return res.status(200).json({ success: true, data: { path: result.path, href: result.href } });
  } catch (error) {
    console.error('Yandex Disk upload URL error:', error.response?.data || error.message);

    return res.status(500).json({ success: false, message: 'Failed to create Yandex Disk upload URL', error: error.response?.data || error.message });
  }
});

app.post('/api/yandex-disk/upload', upload.single('file'),
  async (req, res) => {
    try {
      const file = req.file;
      const path = req.body.path;

      if (!file) {
        return res.status(400).json({ success: false, message: 'File is required' });
      }

      if (!path) {
        return res.status(400).json({ success: false, message: 'Path is required' });
      }

      if (path.startsWith('/') || path.includes('..') || path.includes('\\')) {
        return res.status(400).json({ success: false, message: 'Invalid path' });
      }

      console.log('Uploading file to Yandex Disk:', { path, originalName: file.originalname, size: file.size, mimetype: file.mimetype });

      const result = await uploadFile({ path, buffer: file.buffer, contentType: file.mimetype });

      res.status(200).json({ success: true, data: result });
    } catch (error) {
      console.error('Yandex Disk upload error:', error.response?.data || error.message);

      res.status(500).json({ success: false, message: 'Failed to upload file', error: error.response?.data || error.message });
    }
  }
);

app.delete('/api/yandex-disk/file', async (req, res) => {
  try {
    const { path } = req.query;

    if (typeof path !== 'string' || !path.trim() || path.startsWith('/') || path.includes('..') || path.includes('\\')) {
      return res.status(400).json({ success: false, message: 'Invalid path' });
    }

    console.log('Deleting file from Yandex Disk:', path);

    await deleteFile(path);

    return res.status(200).json({ success: true, data: { path } });
  } catch (error) {
    console.error('Yandex Disk delete error:',error.response?.data || error.message);

    return res.status(500).json({ success: false, message: 'Failed to delete file' });
  }
});

app.put('/api/yandex-disk/file', upload.single('file'),  async (req, res) => {
    try {
      const file = req.file;
      const { path } = req.body;

      if (!file) {
        return res.status(400).json({ success: false, message: 'File is required' });
      }

      if ( typeof path !== 'string' || !path.trim() || path.startsWith('/') || path.includes('..') || path.includes('\\')) {
        return res.status(400).json({ success: false, message: 'Invalid path' });
      }

      const result = await updateFile({path,buffer: file.buffer,contentType: file.mimetype});

      return res.status(200).json({ success: true, data: result });
    } catch (error) {
      console.error('Yandex Disk update error:',error.response?.data || error.message);

      return res.status(500).json({ success: false, message: 'Failed to update file' });
    }
  },
);

app.listen(PORT, () => {
  console.log(`Chatify Yandex Disk Server running on port ${PORT}`);
});
