const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const app = express();

app.use(cors());
app.use(bodyParser.json());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'uploads/');
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + '-' + file.originalname);
  }
});

const upload = multer({ 
  storage: storage,
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'), false);
    }
  }
});

const DATA_FILE = path.join(__dirname, 'products.json');

if (!fs.existsSync('uploads')) {
  fs.mkdirSync('uploads');
}
if (!fs.existsSync(DATA_FILE)) {
  fs.writeFileSync(DATA_FILE, JSON.stringify([]));
}

const readProducts = () => {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch (err) {
    console.error('Error reading products file:', err);
    return [];
  }
};

const writeProducts = (products) => {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(products, null, 2));
  } catch (err) {
    console.error('Error writing products file:', err);
  }
};

const validateProduct = (productData, requireImage = true) => {
  const errors = [];
  
  if (!productData.title || productData.title.trim() === '') {
    errors.push('Title is required');
  }
  
  if (!productData.price || isNaN(parseFloat(productData.price))) {
    errors.push('Valid price is required');
  }
  
  if (requireImage && (!productData.img || productData.img.trim() === '')) {
    errors.push('Image URL or file is required');
  }
  
  return errors;
};

app.get('/api/products', (req, res) => {
  try {
    const products = readProducts();
    res.json(products);
  } catch (err) {
    res.status(500).json({ message: 'Error fetching products' });
  }
});

app.get('/api/products/:id', (req, res) => {
  try {
    const products = readProducts();
    const product = products.find(p => p.id === parseInt(req.params.id));
    if (product) {
      res.json(product);
    } else {
      res.status(404).json({ message: 'Product not found' });
    }
  } catch (err) {
    res.status(500).json({ message: 'Error fetching product' });
  }
});

app.post('/api/products', upload.single('image'), (req, res) => {
  try {
    const products = readProducts();
    let imagePath = '';

    if (req.file) {
      imagePath = `/uploads/${req.file.filename}`;
    } else if (req.body.imageUrl) {
      imagePath = req.body.imageUrl;
    } else {
      return res.status(400).json({ 
        message: 'Either image file or URL is required'
      });
    }

    // Ensure price is formatted with $ and two decimals
    let rawPrice = parseFloat(req.body.price);
    if (isNaN(rawPrice)) {
      return res.status(400).json({ message: 'Invalid price' });
    }
    const formattedPrice = `$${rawPrice.toFixed(2)}`;

    const newProduct = {
      id: products.length > 0 ? Math.max(...products.map(p => p.id)) + 1 : 1,
      title: req.body.title,
      color: req.body.color,
      producer: req.body.producer,
      price: formattedPrice,   // <-- price with $
      inStock: req.body.inStock === 'true',
      img: imagePath,
      createdAt: new Date().toISOString()
    };

    products.push(newProduct);
    writeProducts(products);
    res.status(201).json(newProduct);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Error adding product' });
  }
});


app.put('/api/products/:id', upload.single('image'), (req, res) => {
  try {
    const products = readProducts();
    const index = products.findIndex(p => p.id === parseInt(req.params.id));
    
    if (index === -1) {
      return res.status(404).json({ message: 'Product not found' });
    }
    
    let imagePath = products[index].img;
    
    if (req.file) {
      if (products[index].img.startsWith('/uploads/')) {
        const oldFilename = products[index].img.replace('/uploads/', '');
        try {
          fs.unlinkSync(path.join(__dirname, 'uploads', oldFilename));
        } catch (err) {
          console.error('Error deleting old image:', err);
        }
      }
      imagePath = `/uploads/${req.file.filename}`;
    } else if (req.body.imageUrl) {
      imagePath = req.body.imageUrl;
    }
    
    const updatedProduct = {
      ...products[index],
      title: req.body.title || products[index].title,
      color: req.body.color || products[index].color,
      producer: req.body.producer || products[index].producer,
      price: req.body.price || products[index].price,
      inStock: req.body.inStock === 'true' || req.body.inStock === true,
      img: imagePath
    };
    
    const validationErrors = validateProduct(updatedProduct, false);
    if (validationErrors.length > 0) {
      if (req.file) {
        fs.unlinkSync(path.join(__dirname, 'uploads', req.file.filename));
      }
      return res.status(400).json({ 
        message: 'Validation failed',
        errors: validationErrors 
      });
    }
    
    products[index] = updatedProduct;
    writeProducts(products);
    res.json(updatedProduct);
  } catch (err) {
    console.error('Error updating product:', err);
    res.status(500).json({ message: 'Error updating product' });
  }
});

app.delete('/api/products/:id', (req, res) => {
  try {
    const products = readProducts();
    const productIndex = products.findIndex(p => p.id === parseInt(req.params.id));
    
    if (productIndex === -1) {
      return res.status(404).json({ message: 'Product not found' });
    }
    
    if (products[productIndex].img.startsWith('/uploads/')) {
      const filename = products[productIndex].img.replace('/uploads/', '');
      try {
        fs.unlinkSync(path.join(__dirname, 'uploads', filename));
      } catch (err) {
        console.error('Error deleting product image:', err);
      }
    }
    
    const filteredProducts = products.filter(p => p.id !== parseInt(req.params.id));
    writeProducts(filteredProducts);
    res.json({ message: 'Product deleted successfully' });
  } catch (err) {
    console.error('Error deleting product:', err);
    res.status(500).json({ message: 'Error deleting product' });
  }
});

app.use((err, req, res, next) => {
  console.error(err.stack);
  
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ message: 'File upload error', error: err.message });
  } else if (err) {
    return res.status(500).json({ message: 'Internal server error', error: err.message });
  }
  
  next();
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`Upload directory: ${path.join(__dirname, 'uploads')}`);
});