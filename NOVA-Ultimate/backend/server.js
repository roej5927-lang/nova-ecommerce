require('dotenv').config();

const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const app = express();
app.use(cors());
app.use(express.json({ limit: '100kb' }));

// --- Models ---

const Category = mongoose.model(
  'Category',
  new mongoose.Schema(
    {
      name: { type: String, required: true, trim: true, unique: true, maxlength: 60 }
    },
    { timestamps: true }
  )
);

const Product = mongoose.model(
  'Product',
  new mongoose.Schema(
    {
      name: { type: String, required: true, trim: true, maxlength: 100 },
      description: { type: String, default: '', maxlength: 1000 },
      price: { type: Number, required: true, min: 0 },
      stock: { type: Number, required: true, min: 0, validate: Number.isInteger },
      image: { type: String, default: '' },
      category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true }
    },
    { timestamps: true }
  )
);

const User = mongoose.model(
  'User',
  new mongoose.Schema(
    {
      email: { type: String, required: true, unique: true, lowercase: true, trim: true },
      password: { type: String, required: true },
      role: { type: String, enum: ['customer', 'admin'], default: 'customer' }
    },
    { timestamps: true }
  )
);

// Checkout: all items and stock changes commit together on MongoDB Atlas.
const statuses = ['confirmed', 'packed', 'shipped', 'delivered'];

const Order = mongoose.model(
  'Order',
  new mongoose.Schema(
    {
      user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
      product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
      name: String,
      quantity: Number,
      total: Number,
      subtotal: Number,
      shippingFee: Number,
      items: [
        {
          product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
          name: String,
          quantity: Number,
          price: Number,
          image: String
        }
      ],
      shipping: {
        name: String,
        address: String,
        city: String,
        postal: String,
        country: String,
        method: String
      },
      status: { type: String, enum: statuses, default: 'confirmed' },
      history: [{ status: String, at: Date }]
    },
    { timestamps: true }
  )
);

const Contact = mongoose.model(
  'Contact',
  new mongoose.Schema(
    {
      name: { type: String, required: true, maxlength: 100 },
      email: { type: String, required: true, maxlength: 200 },
      message: { type: String, required: true, maxlength: 2000 },
      status: { type: String, enum: ['new', 'read'], default: 'new' }
    },
    { timestamps: true }
  )
);

// --- Helpers & Middleware ---

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const fail = (status, message) => {
  const err = new Error(message);
  err.status = status;
  throw err;
};

const auth = wrap(async (req, res, next) => {
  let payload;
  try {
    payload = jwt.verify((req.get('authorization') || '').replace(/^Bearer /, ''), process.env.JWT_SECRET);
  } catch {
    fail(401, 'Please log in');
  }

  const user = await User.findById(payload.sub);
  if (!user) fail(401, 'Account not found');

  req.user = user;
  next();
});

const admin = [
  auth,
  (req, res, next) => (req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Admin access required' }))
];

function credentials(body) {
  const { email, password } = body;
  if (
    typeof email !== 'string' ||
    !/^\S+@\S+\.\S+$/.test(email) ||
    typeof password !== 'string' ||
    password.length < 8 ||
    password.length > 72
  ) {
    fail(400, 'Valid email and password (8–72 characters) required');
  }
  return { email: email.trim().toLowerCase(), password };
}

function session(user) {
  return {
    token: jwt.sign({ sub: String(user._id) }, process.env.JWT_SECRET, { expiresIn: '8h' }),
    email: user.email,
    role: user.role
  };
}

const idCheck = (id) => {
  if (!mongoose.isValidObjectId(id)) fail(400, 'Invalid ID');
};

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function validateProduct(b) {
  if (typeof b.name !== 'string' || !b.name.trim()) fail(400, 'Product name is required');
  if (typeof b.price !== 'number' || !Number.isFinite(b.price) || b.price < 0) {
    fail(400, 'Price must be a non-negative number');
  }
  if (!Number.isInteger(b.stock) || b.stock < 0) fail(400, 'Stock must be a non-negative integer');

  idCheck(b.category);
  if (!(await Category.exists({ _id: b.category }))) fail(400, 'Category does not exist');

  if (b.image && (typeof b.image !== 'string' || !/^https?:\/\//i.test(b.image))) {
    fail(400, 'Image must be an HTTP(S) URL');
  }

  return {
    name: b.name,
    price: b.price,
    stock: b.stock,
    category: b.category,
    description: b.description || '',
    image: b.image || ''
  };
}

// --- Routes ---

app.post(
  '/api/auth/register',
  wrap(async (req, res) => {
    const { email, password } = credentials(req.body);
    const user = await User.create({ email, password: await bcrypt.hash(password, 10) });
    res.status(201).json(session(user));
  })
);

app.post(
  '/api/auth/login',
  wrap(async (req, res) => {
    const { email, password } = credentials(req.body);
    const user = await User.findOne({ email });
    if (!user || !(await bcrypt.compare(password, user.password))) {
      fail(401, 'Invalid email or password');
    }
    res.json(session(user));
  })
);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', database: mongoose.connection.readyState === 1 });
});

app.get(
  '/api/categories',
  wrap(async (req, res) => {
    res.json(await Category.find().sort('name'));
  })
);

app.post(
  '/api/categories',
  admin,
  wrap(async (req, res) => {
    if (typeof req.body.name !== 'string' || !req.body.name.trim()) {
      fail(400, 'Category name is required');
    }
    res.status(201).json(await Category.create({ name: req.body.name }));
  })
);

app.put(
  '/api/categories/:id',
  admin,
  wrap(async (req, res) => {
    idCheck(req.params.id);
    if (typeof req.body.name !== 'string' || !req.body.name.trim()) {
      fail(400, 'Category name is required');
    }
    const category = await Category.findByIdAndUpdate(
      req.params.id,
      { name: req.body.name },
      { new: true, runValidators: true }
    );
    if (!category) fail(404, 'Category not found');
    res.json(category);
  })
);

app.delete(
  '/api/categories/:id',
  admin,
  wrap(async (req, res) => {
    idCheck(req.params.id);
    if (await Product.exists({ category: req.params.id })) {
      fail(409, 'Remove or move products before deleting this category');
    }
    if (!(await Category.findByIdAndDelete(req.params.id))) fail(404, 'Category not found');
    res.json({ message: 'Category deleted' });
  })
);

app.get(
  '/api/products',
  wrap(async (req, res) => {
    const filter = {};
    if (req.query.search) {
      filter.name = { $regex: escapeRegex(String(req.query.search).slice(0, 100)), $options: 'i' };
    }
    if (req.query.category) {
      idCheck(req.query.category);
      filter.category = req.query.category;
    }
    res.json(await Product.find(filter).populate('category').sort('-createdAt'));
  })
);

app.get(
  '/api/products/:id',
  wrap(async (req, res) => {
    idCheck(req.params.id);
    const product = await Product.findById(req.params.id).populate('category');
    if (!product) fail(404, 'Product not found');
    res.json(product);
  })
);

app.post(
  '/api/products',
  admin,
  wrap(async (req, res) => {
    res.status(201).json(await Product.create(await validateProduct(req.body)));
  })
);

app.put(
  '/api/products/:id',
  admin,
  wrap(async (req, res) => {
    idCheck(req.params.id);
    const product = await Product.findByIdAndUpdate(
      req.params.id,
      await validateProduct(req.body),
      { new: true, runValidators: true }
    );
    if (!product) fail(404, 'Product not found');
    res.json(product);
  })
);

app.delete(
  '/api/products/:id',
  admin,
  wrap(async (req, res) => {
    idCheck(req.params.id);
    if (!(await Product.findByIdAndDelete(req.params.id))) fail(404, 'Product not found');
    res.json({ message: 'Product deleted' });
  })
);

app.get(
  '/api/orders',
  auth,
  wrap(async (req, res) => {
    res.json(await Order.find({ user: req.user._id }).sort('-createdAt'));
  })
);

app.get(
  '/api/admin/orders',
  admin,
  wrap(async (req, res) => {
    res.json(await Order.find().sort('-createdAt').populate('user', 'email'));
  })
);

app.patch(
  '/api/admin/orders/:id',
  admin,
  wrap(async (req, res) => {
    idCheck(req.params.id);
    const order = await Order.findById(req.params.id);
    if (!order) fail(404, 'Order not found');

    const nextStage = statuses[statuses.indexOf(order.status) + 1];
    if (!nextStage || req.body.status !== nextStage) {
      fail(400, 'Only the next shipping stage is allowed');
    }

    const updated = await Order.findOneAndUpdate(
      { _id: order._id, status: order.status },
      { $set: { status: nextStage }, $push: { history: { status: nextStage, at: new Date() } } },
      { new: true }
    );
    if (!updated) fail(409, 'Order status changed; refresh');

    res.json(updated);
  })
);

app.post(
  '/api/orders',
  auth,
  wrap(async (req, res) => {
    const { items, shipping } = req.body;
    if (!Array.isArray(items) || !items.length || items.length > 50) {
      fail(400, 'Cart must contain 1–50 products');
    }
    if (!shipping || typeof shipping !== 'object') fail(400, 'Shipping information required');

    const address = {};
    for (const k of ['name', 'address', 'city', 'postal', 'country']) {
      if (typeof shipping[k] !== 'string' || !shipping[k].trim() || shipping[k].length > 200) {
        fail(400, 'Invalid shipping ' + k);
      }
      address[k] = shipping[k].trim();
    }
    if (!['standard', 'express'].includes(shipping.method)) fail(400, 'Choose a shipping method');
    address.method = shipping.method;

    const seen = new Set();
    for (const item of items) {
      if (!item || typeof item.product !== 'string') fail(400, 'Invalid product');
      idCheck(item.product);
      if (seen.has(item.product) || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) {
        fail(400, 'Invalid quantity or duplicate product');
      }
      seen.add(item.product);
    }

    let order;
    await mongoose.connection.transaction(async (txSession) => {
      let subtotal = 0;
      const lines = [];

      for (const item of items) {
        const product = await Product.findOneAndUpdate(
          { _id: item.product, stock: { $gte: item.quantity } },
          { $inc: { stock: -item.quantity } },
          { new: true, session: txSession }
        );
        if (!product) fail(409, 'A product is unavailable or stock is insufficient');

        subtotal += Math.round(product.price * 100) * item.quantity;
        lines.push({
          product: product._id,
          name: product.name,
          quantity: item.quantity,
          price: product.price,
          image: product.image
        });
      }

      subtotal /= 100;
      const shippingFee = address.method === 'express' ? 15 : subtotal >= 100 ? 0 : 5;

      [order] = await Order.create(
        [
          {
            user: req.user._id,
            name: lines.map((line) => line.name).join(', '),
            quantity: lines.reduce((sum, line) => sum + line.quantity, 0),
            items: lines,
            shipping: address,
            subtotal,
            shippingFee,
            total: Math.round((subtotal + shippingFee) * 100) / 100,
            status: 'confirmed',
            history: [{ status: 'confirmed', at: new Date() }]
          }
        ],
        { session: txSession }
      );
    });

    res.status(201).json(order);
  })
);

app.post(
  '/api/contact',
  wrap(async (req, res) => {
    const { name, email, message } = req.body;
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      typeof email !== 'string' ||
      !/^\S+@\S+\.\S+$/.test(email) ||
      typeof message !== 'string' ||
      message.trim().length < 5
    ) {
      fail(400, 'Name, email and message required');
    }
    await Contact.create({ name, email, message });
    res.status(201).json({ message: 'Message received' });
  })
);

app.get(
  '/api/contact',
  admin,
  wrap(async (req, res) => {
    res.json(await Contact.find().sort('-createdAt'));
  })
);

app.patch(
  '/api/contact/:id',
  admin,
  wrap(async (req, res) => {
    idCheck(req.params.id);
    const message = await Contact.findByIdAndUpdate(req.params.id, { status: 'read' }, { new: true });
    if (!message) fail(404, 'Message not found');
    res.json(message);
  })
);

app.delete(
  '/api/contact/:id',
  admin,
  wrap(async (req, res) => {
    idCheck(req.params.id);
    if (!(await Contact.findByIdAndDelete(req.params.id))) fail(404, 'Message not found');
    res.json({ message: 'Deleted' });
  })
);

// --- Static Frontend & Error Handling ---

app.use('/api', (req, res) => res.status(404).json({ error: 'API route not found' }));
app.use(express.static(path.join(__dirname, '../frontend/dist')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, '../frontend/dist/index.html')));

app.use((err, req, res, next) => {
  const status =
    err.status ||
    (err.code === 11000 ? 409 : err.name === 'ValidationError' || err.name === 'CastError' ? 400 : 500);
  if (status === 500) console.error(err);
  res.status(status).json({
    error: status === 500 ? 'Server error' : err.code === 11000 ? 'Name already exists' : err.message
  });
});

// --- Seed & Startup ---

async function seed() {
  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    const { email, password } = credentials({
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD
    });
    const existing = await User.findOne({ email });
    if (!existing) {
      await User.create({ email, password: await bcrypt.hash(password, 10), role: 'admin' });
    } else if (existing.role !== 'admin') {
      throw new Error('ADMIN_EMAIL is already registered as a customer');
    }
  }

  if ((await Product.countDocuments()) || process.env.SEED_DEMO === 'false') return;

  const groups = [
    [
      'Technology',
      [
        ['Wireless Headphones', 129, 15, 'photo-1505740420928-5e560c06d30e'],
        ['Studio Keyboard', 89, 20, 'photo-1587829741301-dc798b83add3'],
        ['Smart Watch', 149, 12, 'photo-1523275335684-37898b6baf30']
      ]
    ],
    [
      'Lifestyle',
      [
        ['Everyday Backpack', 59, 18, 'photo-1553062407-98eeb64c6a62'],
        ['Classic Sneakers', 79, 24, 'photo-1542291026-7eec264c27ff'],
        ['Premium Sunglasses', 49, 10, 'photo-1511499767150-a48a237f0083']
      ]
    ],
    [
      'Home',
      [
        ['Desk Lamp', 45, 12, 'photo-1507473885765-e6ed057f782c'],
        ['Minimal Chair', 119, 8, 'photo-1503602642458-232111445657']
      ]
    ]
  ];

  for (const [name, items] of groups) {
    const category = await Category.findOneAndUpdate(
      { name },
      { $setOnInsert: { name } },
      { upsert: true, new: true }
    );
    for (const [itemName, price, stock, img] of items) {
      await Product.create({
        name: itemName,
        price,
        stock,
        category: category._id,
        description: 'A thoughtfully selected everyday essential.',
        image: `https://images.unsplash.com/${img}?w=700&auto=format&fit=crop`
      });
    }
  }

  console.log('Demo products seeded');
}

async function start() {
  if (!process.env.MONGO_URI) throw new Error('Set MONGO_URI in backend/.env');
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('Set JWT_SECRET (32+ characters) in backend/.env');
  }

  console.log('Connecting to MongoDB...');
await mongoose.connect(process.env.MONGO_URI, {
  dbName: "nova_hackathon_final",
  serverSelectionTimeoutMS: 12000
});  console.log('Database connected; preparing inventory...');
  await seed();
  console.log('MongoDB connected');

  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`NOVA ready at http://localhost:${port}`));
}

start().catch((err) => {
  console.error(err.message);
  process.exit(1);
});