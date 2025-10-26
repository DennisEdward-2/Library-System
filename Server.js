const express = require('express');
const mysql = require('mysql2');
const bodyParser = require('body-parser');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public'))); // Serve static files from 'public' directory

// MySQL connection
const db = mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: '7495',
    database: 'Spriggan_library'
});

// Connect to MySQL
db.connect(err => {
    if (err) {
        console.error('Could not connect to MySQL:', err);
        process.exit(1);
    }
    console.log('MySQL Connected...');

  
    const createBooksTableSQL = `
        CREATE TABLE IF NOT EXISTS Books (
            id INT AUTO_INCREMENT PRIMARY KEY,
            book_number VARCHAR(20) NOT NULL UNIQUE,
            title VARCHAR(255) NOT NULL,
            author VARCHAR(100) NOT NULL,
            copies INT NOT NULL DEFAULT 1,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `;

    db.query(createBooksTableSQL, (err) => {
        if (err) {
            console.error('Error creating books table:', err);
        } else {
            console.log('Books table ready');
        }
    });
});

// Search books endpoint
app.get('/search-books', (req, res) => {
    const { query } = req.query;

    if (!query) {
        return res.status(400).json({ error: 'Search query is required' });
    }

    const searchSQL = `
        SELECT * FROM Books 
        WHERE title LIKE ? OR book_number LIKE ? OR author LIKE ?
        ORDER BY title
    `;
    const searchPattern = `%${query}%`;

    db.query(searchSQL, [searchPattern, searchPattern, searchPattern], (err, results) => {
        if (err) {
            console.error('Error searching books:', err);
            return res.status(500).json({ error: 'Failed to search books' });
        }
        res.json(results);
    });
});

// Borrow book endpoint
app.post('/borrow-book', (req, res) => {
    const { book_number } = req.body;

    if (!book_number) {
        return res.status(400).json({ error: 'Book number is required' });
    }

    const checkSQL = 'SELECT copies FROM Books WHERE book_number = ?';
    db.query(checkSQL, [book_number], (err, results) => {
        if (err) {
            console.error('Error checking book:', err);
            return res.status(500).json({ error: 'Failed to check book availability' });
        }

        if (results.length === 0) {
            return res.status(404).json({ error: 'Book not found' });
        }

        if (results[0].copies <= 0) {
            return res.status(400).json({ error: 'No copies available for this book' });
        }

        const updateSQL = 'UPDATE Books SET copies = copies - 1 WHERE book_number = ?';
        db.query(updateSQL, [book_number], (err) => {
            if (err) {
                console.error('Error updating book copies:', err);
                return res.status(500).json({ error: 'Failed to borrow book' });
            }
            res.json({ message: 'Book borrowed successfully!' });
        });
    });
});

// Return book endpoint
app.post('/return-book', (req, res) => {
    const { book_number } = req.body;

    if (!book_number) {
        return res.status(400).json({ error: 'Book number is required' });
    }

    const updateSQL = 'UPDATE Books SET copies = copies + 1 WHERE book_number = ?';
    db.query(updateSQL, [book_number], (err) => {
        if (err) {
            console.error('Error returning book:', err);
            return res.status(500).json({ error: 'Failed to return book' });
        }
        res.json({ message: 'Book returned successfully!' });
    });
});

// Get all books endpoint
app.get('/books', (req, res) => {
    const sql = 'SELECT * FROM Books ORDER BY title';
    db.query(sql, (err, results) => {
        if (err) {
            console.error('Error fetching books:', err);
            return res.status(500).json({ error: 'Failed to fetch books' });
        }
        res.json(results);
    });
});

// Health check endpoint
app.get('/health', (req, res) => {
    res.json({ status: 'OK', message: 'Server is running' });
});


// Get all users endpoint
app.get('/users', (req, res) => {
    const sql = 'SELECT id, username, email, phone_number, national_id, created_at FROM Users ORDER BY created_at DESC';
    db.query(sql, (err, results) => {
        if (err) {
            console.error('Error fetching users:', err);
            return res.status(500).json({ error: 'Failed to fetch users' });
        }
        res.json(results);
    });
});

// Start server
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});