const express = require('express');
const mysql = require('mysql2');
const bodyParser = require('body-parser');
const cors = require('cors');
const bcrypt = require('bcrypt');
const session = require('express-session');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = 3000;

// Create uploads directory if it doesn't exist
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir);
    console.log('Uploads directory created');
}

// Middleware
app.use(cors({
    origin: true, // Allow all origins
    credentials: true
}));
app.use(bodyParser.json());
app.use(session({
    secret: 'spriggan_library_secret_key_2025',
    resave: false,
    saveUninitialized: false,
    cookie: { 
        secure: false, 
        maxAge: 24 * 60 * 60 * 1000 
    }
}));

// Serve static files
app.use('/uploads', express.static('uploads'));

// Configure storage for multer
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'uploads/');
    },
    filename: (req, file, cb) => {
        const userId = req.session.userId || 'unknown';
        const ext = path.extname(file.originalname);
        const timestamp = Date.now();
        cb(null, `user_${userId}_${timestamp}${ext}`);
    }
});

const upload = multer({ 
    storage: storage,
    limits: {
        fileSize: 5 * 1024 * 1024 // 5MB limit
    },
    fileFilter: (req, file, cb) => {
        if (file.mimetype.startsWith('image/')) {
            cb(null, true);
        } else {
            cb(new Error('Only image files are allowed!'), false);
        }
    }
});

// Database connection
const db = mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: '7495',
    database: 'Spriggan_library',
    connectTimeout: 60000,
    reconnect: true
});

// Connect to MySQL with retry logic
function connectToDatabase() {
    db.connect((err) => {
        if (err) {
            console.error('Error connecting to MySQL:', err.message);
            console.log('Retrying connection in 5 seconds...');
            setTimeout(connectToDatabase, 5000);
            return;
        }
        console.log('MySQL Connected successfully...');
        
        createTables();
    });
}

function createTables() {
    const createUsersTable = `
        CREATE TABLE IF NOT EXISTS Users (
            id INT(6) UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(30) NOT NULL UNIQUE,
            phone_number VARCHAR(15),
            national_id VARCHAR(20) UNIQUE,
            email VARCHAR(50) NOT NULL UNIQUE,
            password VARCHAR(255) NOT NULL,
            profilePicture VARCHAR(255),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        )
    `;

    db.query(createUsersTable, (err) => {
        if (err) {
            console.error('Error creating Users table:', err.message);
        } else {
            console.log('Users table ready');
        }
    });
}

// Start database connection
connectToDatabase();

// Handle database connection errors
db.on('error', (err) => {
    console.error('Database error:', err);
    if (err.code === 'PROTOCOL_CONNECTION_LOST') {
        connectToDatabase();
    } else {
        throw err;
    }
});

// Middleware to check if user is authenticated
const requireAuth = (req, res, next) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Unauthorized. Please login.' });
    }
    next();
};

// Health check endpoint
app.get('/health', (req, res) => {
    res.json({ status: 'OK', message: 'Server is running' });
});

// Signup endpoint
app.post('/signup', async (req, res) => {
    try {
        const { username, phone_number, national_id, email, password } = req.body;

        // Validation
        if (!username || !phone_number || !national_id || !email || !password) {
            return res.status(400).json({ error: 'All fields are required.' });
        }

        if (password.length < 6) {
            return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
        }

        // Check if user already exists
        const checkUserSql = 'SELECT * FROM Users WHERE email = ? OR username = ? OR national_id = ?';
        db.query(checkUserSql, [email, username, national_id], async (err, results) => {
            if (err) {
                console.error('Database error:', err);
                return res.status(500).json({ error: 'Internal server error.' });
            }

            if (results.length > 0) {
                const existingUser = results[0];
                if (existingUser.email === email) {
                    return res.status(409).json({ error: 'Email already exists.' });
                }
                if (existingUser.username === username) {
                    return res.status(409).json({ error: 'Username already exists.' });
                }
                if (existingUser.national_id === national_id) {
                    return res.status(409).json({ error: 'National ID already registered.' });
                }
            }

            // Hash password and create user
            const hashedPassword = await bcrypt.hash(password, 12);
            const sql = 'INSERT INTO Users (username, phone_number, national_id, email, password) VALUES (?, ?, ?, ?, ?)';
            
            db.query(sql, [username, phone_number, national_id, email, hashedPassword], (err, result) => {
                if (err) {
                    console.error('Error creating user:', err);
                    return res.status(500).json({ error: 'Failed to create user account.' });
                }

                // Set session
                req.session.userId = result.insertId;
                req.session.username = username;

                res.status(201).json({ 
                    message: 'User registered successfully!',
                    user: { id: result.insertId, username }
                });
            });
        });
    } catch (error) {
        console.error('Signup error:', error);
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Login endpoint
app.post('/login', (req, res) => {
    try {
        const { username, password } = req.body;

        if (!username || !password) {
            return res.status(400).json({ error: 'Username and password are required.' });
        }

        const sql = 'SELECT * FROM Users WHERE username = ? OR email = ?';
        db.query(sql, [username, username], async (err, results) => {
            if (err) {
                console.error('Database error:', err);
                return res.status(500).json({ error: 'Internal server error.' });
            }

            if (results.length === 0) {
                return res.status(401).json({ error: 'Invalid username or password' });
            }

            const user = results[0];
            const match = await bcrypt.compare(password, user.password);
            
            if (!match) {
                return res.status(401).json({ error: 'Invalid username or password' });
            }

            // Set session
            req.session.userId = user.id;
            req.session.username = user.username;

            res.status(200).json({ 
                message: 'Login successful', 
                user: { 
                    id: user.id, 
                    username: user.username,
                    email: user.email
                } 
            });
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Logout endpoint
app.post('/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            console.error('Logout error:', err);
            return res.status(500).json({ error: 'Failed to logout.' });
        }
        res.clearCookie('connect.sid');
        res.json({ message: 'Logout successful' });
    });
});

// Get user details endpoint
app.get('/getUserDetails', requireAuth, (req, res) => {
    const userId = req.session.userId;

    const sql = 'SELECT id, username, email, phone_number, national_id, profilePicture FROM Users WHERE id = ?';
    db.query(sql, [userId], (err, results) => {
        if (err) {
            console.error('Database error:', err);
            return res.status(500).json({ error: 'Failed to fetch user details.' });
        }

        if (results.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json(results[0]);
    });
});

// Upload profile image endpoint
app.post('/uploadProfileImage', requireAuth, upload.single('image'), (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded or invalid file type.' });
        }

        const userId = req.session.userId;
        const profilePicturePath = `/uploads/${req.file.filename}`;

        // First, get old profile picture to delete it
        const getOldPictureSql = 'SELECT profilePicture FROM Users WHERE id = ?';
        db.query(getOldPictureSql, [userId], (err, results) => {
            if (err) {
                console.error('Error getting old profile picture:', err);
                // Continue with update even if we can't delete old picture
            } else if (results[0] && results[0].profilePicture) {
                // Delete old profile picture
                const oldPicturePath = path.join(__dirname, results[0].profilePicture);
                if (fs.existsSync(oldPicturePath)) {
                    fs.unlinkSync(oldPicturePath);
                }
            }

            // Update database with new profile picture
            const updateSql = 'UPDATE Users SET profilePicture = ? WHERE id = ?';
            db.query(updateSql, [profilePicturePath, userId], (err) => {
                if (err) {
                    console.error('Error updating profile picture:', err);
                    return res.status(500).json({ error: 'Failed to update profile picture.' });
                }

                res.json({ 
                    message: 'Image uploaded successfully',
                    profilePicture: profilePicturePath
                });
            });
        });
    } catch (error) {
        console.error('Upload error:', error);
        res.status(500).json({ error: 'Failed to upload image.' });
    }
});

// Reset password endpoint
app.post('/reset-password', async (req, res) => {
    try {
        const { username, newPassword } = req.body;
        
        if (!username || !newPassword) {
            return res.status(400).json({ error: 'Username and new password are required.' });
        }

        if (newPassword.length < 6) {
            return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
        }

        const hashedPassword = await bcrypt.hash(newPassword, 12);
        const sql = 'UPDATE Users SET password = ? WHERE username = ? OR email = ?';
        
        db.query(sql, [hashedPassword, username, username], (err, result) => {
            if (err) {
                console.error('Database error:', err);
                return res.status(500).json({ error: 'Failed to reset password.' });
            }

            if (result.affectedRows === 0) {
                return res.status(404).json({ error: 'User not found' });
            }

            res.json({ message: 'Password reset successfully' });
        });
    } catch (error) {
        console.error('Reset password error:', error);
        res.status(500).json({ error: 'Failed to reset password.' });
    }
});

// Check authentication status
app.get('/check-auth', (req, res) => {
    if (req.session.userId) {
        res.json({ authenticated: true, userId: req.session.userId });
    } else {
        res.json({ authenticated: false });
    }
});

// Error handling middleware
app.use((error, req, res, next) => {
    console.error('Unhandled error:', error);
    if (error instanceof multer.MulterError) {
        if (error.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({ error: 'File too large. Maximum size is 5MB.' });
        }
    }
    res.status(500).json({ error: 'Internal server error.' });
});

// 404 handler
app.use((req, res) => {
    res.status(404).json({ error: 'Endpoint not found' });
});

// Graceful shutdown
process.on('SIGINT', () => {
    console.log('\nShutting down gracefully...');
    db.end((err) => {
        if (err) {
            console.error('Error closing database connection:', err);
        } else {
            console.log('Database connection closed.');
        }
        process.exit(0);
    });
});

// Start the server
app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log('Health check available at http://localhost:3000/health');
}); 