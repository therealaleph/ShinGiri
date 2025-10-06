const express = require('express');
const { ethers } = require('ethers');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const crypto = require('crypto');
const path = require('path');
require('dotenv').config();

class VotingServer {
    constructor() {
        this.app = express();
        this.provider = new ethers.JsonRpcProvider('http://localhost:8545');
        this.relayerWallet = null;
        this.contract = null;
        this.contractAddress = process.env.CONTRACT_ADDRESS || '0xB7f8BC63BbcaD18155201308C8f3540b07f84F5e';
        this.port = process.env.SERVER_PORT || 45196;
        this.db = null;
        
        this.setupMiddleware();
        this.setupDatabase();
        this.setupRoutes();
        this.initializeRelayer();
    }

    setupMiddleware() {
        // Log all requests
        this.app.use((req, res, next) => {
            next();
        });
        
        // Configure CORS for production domain
        this.app.use(cors({
            origin: [
                'https://blockchainelections.aleph.wtf',
                'http://blockchainelections.aleph.wtf',
                'http://localhost:45196',
                'http://127.0.0.1:45196',
                'http://0.0.0.0:45196'
            ],
            credentials: true,
            methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
            allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
        }));
        this.app.use(express.json());
    }

    setupDatabase() {
        this.db = new sqlite3.Database(process.env.DB_PATH || './votes.db');
        
        // Create votes table
        this.db.run(`
            CREATE TABLE IF NOT EXISTS votes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                voter_address TEXT NOT NULL,
                option_index INTEGER NOT NULL,
                vote_hash TEXT UNIQUE NOT NULL,
                timestamp INTEGER NOT NULL,
                signature TEXT NOT NULL,
                turnstile_token TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);
        
    }

    async initializeRelayer() {
        try {
            // Create a relayer wallet (in production, use a secure key management system)
            this.relayerWallet = new ethers.Wallet(
                '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80', // Account #0 private key
                this.provider
            );

            // Contract ABI for Persian voting
            const contractABI = [
                "function voteForOption(uint256 _optionIndex, address _voter, bytes memory _signature, string memory _message)",
                "function hasVoted(address) view returns (bool)",
                "function getVotingStatus() view returns (bool active, uint256 endTime, uint256 currentTime)",
                "function getVoteOptions() view returns (tuple(string name, uint256 voteCount)[])",
                "function getVoterChoice(address) view returns (uint256)",
                "function getTotalVotes() view returns (uint256)"
            ];

            this.contract = new ethers.Contract(this.contractAddress, contractABI, this.relayerWallet);

        } catch (error) {
            console.error('Error initializing relayer:', error);
        }
    }

    setupRoutes() {
        // API Routes
        this.app.get('/api/health', (req, res) => {
            res.status(200).json({ 
                status: 'healthy', 
                relayerAddress: this.relayerWallet?.address,
                contractAddress: this.contractAddress
            });
        });

        this.app.post('/api/verify-turnstile', async (req, res) => {
            const { token } = req.body;
            
            if (!token) {
                return res.status(400).json({ success: false, error: 'Turnstile token required' });
            }

            try {
                const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/x-www-form-urlencoded',
                    },
                    body: new URLSearchParams({
                        secret: process.env.TURNSTILE_SECRET_KEY,
                        response: token
                    })
                });

                const result = await response.json();
                
                if (result.success) {
                    res.json({ success: true, message: 'Turnstile verification successful' });
                } else {
                    res.status(400).json({ success: false, error: 'Turnstile verification failed' });
                }
            } catch (error) {
                console.error('Turnstile verification error:', error);
                res.status(500).json({ success: false, error: 'Turnstile verification error' });
            }
        });

        this.app.post('/api/relay-vote', async (req, res) => {
            const { voter, optionIndex, signature, message, turnstileToken } = req.body;

            // Validate input
            if (!voter || optionIndex === undefined || !signature || !message) {
                return res.status(400).json({ 
                    success: false, 
                    error: 'Missing required fields' 
                });
            }

            try {
            // Verify Turnstile token (skip if secret key not set)
            if (turnstileToken && process.env.TURNSTILE_SECRET_KEY) {
                    
                    const turnstileResponse = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/x-www-form-urlencoded',
                        },
                        body: new URLSearchParams({
                            secret: process.env.TURNSTILE_SECRET_KEY,
                            response: turnstileToken
                        })
                    });

                    const turnstileResult = await turnstileResponse.json();
                    
                    if (!turnstileResult.success) {
                        return res.status(400).json({ 
                            success: false, 
                            error: 'Turnstile verification failed: ' + (turnstileResult['error-codes'] ? turnstileResult['error-codes'].join(', ') : 'Unknown error')
                        });
                    }
                } else if (turnstileToken && !process.env.TURNSTILE_SECRET_KEY) {
                }

                // Debug logging
                
                // Verify the signature using the same format as the contract
                const contractMessageHash = ethers.keccak256(
                    ethers.solidityPacked(['address', 'uint256', 'address'], [this.contractAddress, optionIndex, voter])
                );
                const recoveredAddress = ethers.verifyMessage(message, signature);

                if (recoveredAddress.toLowerCase() !== voter.toLowerCase()) {
                    return res.status(400).json({ 
                        success: false, 
                        error: 'Invalid signature'
                    });
                }

                // Check if already voted
                try {
                    const alreadyVoted = await this.contract.hasVoted(voter);
                    if (alreadyVoted) {
                        const voterChoice = await this.contract.getVoterChoice(voter);
                        const options = await this.contract.getVoteOptions();
                        const persianOptions = { 'نه': 'نه', 'خیر': 'خیر' };
                        const chosenOption = persianOptions[options[voterChoice].name] || options[voterChoice].name;
                        return res.status(400).json({ 
                            success: false, 
                            error: `شما قبلاً برای "${chosenOption}" رای داده‌اید` 
                        });
                    }
                } catch (error) {
                    console.error('Error checking if already voted:', error);
                    return res.status(500).json({ 
                        success: false, 
                        error: 'خطا در بررسی وضعیت رای: ' + error.message 
                    });
                }

                // Create secure vote hash
                const voteHash = this.createVoteHash(voter, optionIndex, signature);

                // Check if vote hash already exists
                this.db.get('SELECT id FROM votes WHERE vote_hash = ?', [voteHash], (err, row) => {
                    if (err) {
                        console.error('Database error:', err);
                        return res.status(500).json({ success: false, error: 'Database error' });
                    }
                    
                    if (row) {
                        return res.status(400).json({ 
                            success: false, 
                            error: 'Duplicate vote detected' 
                        });
                    }

                    // Store vote in database
                    this.db.run(
                        'INSERT INTO votes (voter_address, option_index, vote_hash, timestamp, signature, turnstile_token) VALUES (?, ?, ?, ?, ?, ?)',
                        [voter, optionIndex, voteHash, Math.floor(Date.now() / 1000), signature, turnstileToken || null],
                        async (err) => {
                            if (err) {
                                console.error('Database insert error:', err);
                                return res.status(500).json({ success: false, error: 'Database error' });
                            }

                            // Send transaction to blockchain
                            try {
                                const tx = await this.contract.voteForOption(optionIndex, voter, signature, message);
                                await tx.wait();
                                
                                res.status(200).json({
                                    success: true,
                                    message: 'رای شما با موفقیت ثبت شد!',
                                    txHash: tx.hash,
                                    voteId: this.lastID
                                });
                            } catch (error) {
                                console.error('Blockchain transaction error:', error);
                                res.status(500).json({
                                    success: false,
                                    error: 'خطا در ثبت رای در بلاک‌چین'
                                });
                            }
                        }
                    );
                });

            } catch (error) {
                console.error('Error relaying vote:', error);
                res.status(500).json({ 
                    success: false, 
                    error: 'خطا در پردازش رای: ' + error.message 
                });
            }
        });

        this.app.get('/api/results', async (req, res) => {
            try {
                const options = await this.contract.getVoteOptions();
                const totalVotes = await this.contract.getTotalVotes();
                const [isActive, endTime, currentTime] = await this.contract.getVotingStatus();
                
                res.json({
                    success: true,
                    question: "جمهوری اسلامی:",
                    options: options.map(option => ({
                        name: option.name,
                        voteCount: option.voteCount.toString()
                    })),
                    totalVotes: totalVotes.toString(),
                    isActive: isActive,
                    endTime: endTime.toString(),
                    currentTime: currentTime.toString()
                });
            } catch (error) {
                console.error('Error getting results:', error);
                res.status(500).json({ success: false, error: 'خطا در دریافت نتایج' });
            }
        });

        // Serve static files (frontend) - only for non-API routes
        this.app.use(express.static('.', { index: false }));
        
        // Catch-all handler for SPA - must be last
        this.app.get('*', (req, res) => {
            res.sendFile(path.join(__dirname, 'index.html'));
        });
    }

    createVoteHash(voter, optionIndex, signature) {
        const salt = process.env.VOTE_HASH_SALT || 'default_salt';
        const data = `${voter}-${optionIndex}-${signature}-${salt}`;
        return crypto.createHash('sha256').update(data).digest('hex');
    }

    start(port = this.port) {
        this.app.listen(port, '0.0.0.0', () => {
        });
    }
}

// Start the server
const server = new VotingServer();
server.start();
