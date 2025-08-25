const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const nodemailer = require('nodemailer');
require('dotenv').config();

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Debug environment variables
console.log('=== Environment Variables Check ===');
console.log('MONGODB_URI:', process.env.MONGODB_URI ? 'Found' : 'Missing');
console.log('EMAIL_USER:', process.env.EMAIL_USER);
console.log('EMAIL_PASS:', process.env.EMAIL_PASS ? `Found (${process.env.EMAIL_PASS.length} chars)` : 'Missing');
console.log('=====================================');

// ================== Nodemailer Config ==================
let transporter;

try {
  // Detect email service based on email address
  let service = 'gmail'; // default
  let config = {};
  
  if (process.env.EMAIL_USER?.includes('outlook.com') || process.env.EMAIL_USER?.includes('hotmail.com')) {
    service = 'outlook';
    // Try direct SMTP configuration for Outlook
    config = {
      host: 'smtp-mail.outlook.com',
      port: 587,
      secure: false, // true for 465, false for other ports
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
      },
      tls: {
        ciphers: 'SSLv3'
      }
    };
  } else {
    config = {
      service: service,
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
      }
    };
  }
  
  console.log(`Using email service: ${service}`);
  
  transporter = nodemailer.createTransport(config);
  
  // Test email configuration - but don't crash if it fails
  transporter.verify((error, success) => {
    if (error) {
      console.error('❌ Email configuration error:', error.message);
      console.log('💡 Try enabling "Less secure app access" at https://myaccount.google.com/lesssecureapps');
      console.log('💡 Or create an Outlook account for easier setup');
    } else {
      console.log('✅ Email server is ready');
    }
  });
} catch (error) {
  console.error('Failed to create email transporter:', error);
}

// ================== MongoDB Connection ==================
const connectDB = async () => {
  try {
    console.log('Attempting to connect to MongoDB...');
    // Remove deprecated options
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB Atlas');
  } catch (error) {
    console.error('❌ MongoDB connection error:', error.message);
    console.log('💡 Check your MongoDB Atlas connection string and network access');
    // Don't exit the process, let the server continue
  }
};

// Connect to database
connectDB();

const db = mongoose.connection;
db.on('error', (error) => {
  console.error('MongoDB connection error:', error.message);
});
db.once('open', () => {
  console.log('✅ MongoDB connection established');
});

// ================== Delivery Schema ==================
const deliverySchema = new mongoose.Schema({
  customerEmail: { type: String },
  deliveryId: { type: String, required: true, unique: true },
  orderId: { type: String, required: true },
  customer: { type: String, required: true },
  customerPhone: { type: String, default: '' },
  address: { type: String, required: true },
  assignedTo: { type: String, required: true },
  driverPhone: { type: String, default: '' },
  scheduledDate: { type: Date, required: true },
  deliveryTime: { type: String, default: '' },
  priority: { type: String, enum: ['High', 'Medium', 'Low'], default: 'Medium' },
  packageCount: { type: Number, default: 1 },
  totalWeight: { type: String, default: '' },
  deliveryFee: { type: String, default: '' },
  paymentStatus: { type: String, enum: ['Paid', 'Pending'], default: 'Pending' },
  notes: { type: String, default: '' },
  status: { type: String, enum: ['Pending', 'In Progress', 'Delivered', 'Cancelled'], default: 'Pending' }
}, { timestamps: true });

// Auto-update updatedAt
deliverySchema.pre('save', function(next) {
  this.updatedAt = Date.now();
  next();
});

const Delivery = mongoose.model('Delivery', deliverySchema);

// ================== Helper ==================
function getStatusEmailColor(status) {
  switch (status) {
    case 'Pending': return '#d69e2e';
    case 'In Progress': return '#3182ce';
    case 'Delivered': return '#38a169';
    case 'Cancelled': return '#e53e3e';
    default: return '#718096';
  }
}

// ================== Routes ==================

// Get all deliveries
app.get('/api/deliveries', async (req, res) => {
  try {
    const deliveries = await Delivery.find().sort({ createdAt: -1 });
    res.json(deliveries);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get single delivery
app.get('/api/deliveries/:id', async (req, res) => {
  try {
    const delivery = await Delivery.findById(req.params.id);
    if (!delivery) {
      return res.status(404).json({ message: 'Delivery not found' });
    }
    res.json(delivery);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Create new delivery
app.post('/api/deliveries', async (req, res) => {
  try {
    const delivery = new Delivery(req.body);
    const savedDelivery = await delivery.save();
    res.status(201).json(savedDelivery);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// Update delivery
app.put('/api/deliveries/:id', async (req, res) => {
  try {
    const delivery = await Delivery.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true, runValidators: true }
    );
    if (!delivery) {
      return res.status(404).json({ message: 'Delivery not found' });
    }
    res.json(delivery);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// Delete delivery
app.delete('/api/deliveries/:id', async (req, res) => {
  try {
    const delivery = await Delivery.findByIdAndDelete(req.params.id);
    if (!delivery) {
      return res.status(404).json({ message: 'Delivery not found' });
    }
    res.json({ message: 'Delivery deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Update delivery status
app.patch('/api/deliveries/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    const delivery = await Delivery.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true, runValidators: true }
    );
    if (!delivery) {
      return res.status(404).json({ message: 'Delivery not found' });
    }
    res.json(delivery);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// Send tracking email endpoint
app.post('/api/send-tracking-email', async (req, res) => {
  try {
    const { delivery, customerEmail } = req.body;
    
    // Check if email transporter is available
    if (!transporter) {
      return res.status(503).json({ 
        success: false, 
        error: 'Email service not configured properly. Please check server logs.' 
      });
    }
    
    // Validate input
    if (!delivery || !customerEmail) {
      return res.status(400).json({ 
        success: false, 
        error: 'Missing delivery data or customer email' 
      });
    }

    console.log('Sending email to:', customerEmail);
    console.log('Delivery data:', JSON.stringify(delivery, null, 2));

    const emailHTML = `
      <html>
      <body style="font-family: Arial, sans-serif; margin: 0; padding: 20px;">
        <div style="max-width: 600px; margin: 0 auto; background: #f9f9f9; padding: 20px; border-radius: 10px;">
          <h2 style="color: #333;">📦 Delivery Update</h2>
          <p>Dear <strong>${delivery.customer || 'Customer'}</strong>,</p>
          <p>Your delivery status has been updated:</p>
          <div style="background: white; padding: 15px; border-radius: 5px; margin: 15px 0;">
            <p><strong>Status:</strong> 
              <span style="color:white; padding:6px 12px; background:${getStatusEmailColor(delivery.status)}; border-radius: 4px; font-weight: bold;">
                ${delivery.status || 'Pending'}
              </span>
            </p>
            <p><strong>Order ID:</strong> ${delivery.orderId || 'N/A'}</p>
            <p><strong>Delivery Address:</strong> ${delivery.address || 'N/A'}</p>
            <p><strong>Assigned Driver:</strong> ${delivery.assignedTo || 'N/A'}</p>
            ${delivery.driverPhone ? `<p><strong>Driver Phone:</strong> ${delivery.driverPhone}</p>` : ''}
            ${delivery.notes ? `<p><strong>Notes:</strong> ${delivery.notes}</p>` : ''}
          </div>
          <p style="color: #666; font-size: 14px;">Thank you for choosing our delivery service!</p>
          <p style="color: #999; font-size: 12px;">This is an automated message. Please do not reply to this email.</p>
        </div>
      </body>
      </html>
    `;

    const mailOptions = {
      from: `"Delivery Service" <${process.env.EMAIL_USER}>`,
      to: customerEmail,
      subject: `📦 Delivery Update - Order ${delivery.orderId || 'Unknown'}`,
      html: emailHTML
    };

    console.log('Sending email with options:', {
      from: mailOptions.from,
      to: mailOptions.to,
      subject: mailOptions.subject
    });

    const result = await transporter.sendMail(mailOptions);
    console.log('✅ Email sent successfully! Message ID:', result.messageId);

    res.json({ 
      success: true, 
      message: 'Email sent successfully',
      messageId: result.messageId 
    });

  } catch (error) {
    console.error('❌ Email sending error:', error);
    
    // More specific error messages
    let errorMessage = 'Failed to send email';
    if (error.code === 'EAUTH') {
      errorMessage = 'Email authentication failed. Please check email credentials and enable "Less secure app access".';
    } else if (error.code === 'ENOTFOUND') {
      errorMessage = 'Email server not found. Please check internet connection.';
    } else if (error.code === 'ECONNREFUSED') {
      errorMessage = 'Connection refused by email server. Please try again later.';
    }
    
    res.status(500).json({ 
      success: false, 
      error: errorMessage, 
      details: error.message,
      code: error.code 
    });
  }
});

// Test endpoint to check if server is working
app.get('/api/test', (req, res) => {
  res.json({ 
    message: 'Server is running!', 
    mongodb: mongoose.connection.readyState === 1 ? 'Connected' : 'Disconnected',
    email: transporter ? 'Configured' : 'Not configured'
  });
});

// ================== Server ==================
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📧 Email configured for: ${process.env.EMAIL_USER || 'Not set'}`);
  console.log(`🔗 Test endpoint: http://localhost:${PORT}/api/test`);
  console.log('=====================================');
});