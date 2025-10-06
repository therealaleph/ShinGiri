class PersianVotingApp {
    constructor() {
        this.provider = null;
        this.signer = null;
        this.contract = null;
        this.contractAddress = window.VITE_CONTRACT_ADDRESS || '0x0000000000000000000000000000000000000000';
        this.selectedOption = null;
        this.relayerEndpoint = (window.WEBSITE_URL || 'https://blockchainelections.aleph.wtf') + '/api/relay-vote';
        this.turnstileToken = null;
        
        this.initializeElements();
        this.setupEventListeners();
        this.loadContract();
        this.checkMobileSupport();
        this.checkMetaMaskStatus();
        this.loadTheme();
        this.loadResults();
        this.startAutoRefresh();
    }

    initializeElements() {
        this.connectWalletBtn = document.getElementById('connectWallet');
        this.refreshConnectionBtn = document.getElementById('refreshConnection');
        this.disconnectWalletBtn = document.getElementById('disconnectWallet');
        this.walletInfo = document.getElementById('walletInfo');
        this.walletAddress = document.getElementById('walletAddress');
        this.votingStatus = document.getElementById('votingStatus');
        this.statusText = document.getElementById('statusText');
        this.loading = document.getElementById('loading');
        this.message = document.getElementById('message');
        this.votingSection = document.getElementById('votingSection');
        this.voteOptions = document.getElementById('voteOptions');
        this.castVoteBtn = document.getElementById('castVote');
        this.resultsSection = document.getElementById('resultsSection');
        this.results = document.getElementById('results');
        this.refreshResultsBtn = document.getElementById('refreshResults');
        this.votingQuestion = document.getElementById('votingQuestion');
    }

    setupEventListeners() {
        this.connectWalletBtn.addEventListener('click', () => {
            this.connectWallet();
        });
        this.refreshConnectionBtn.addEventListener('click', () => {
            this.refreshConnection();
        });
        this.disconnectWalletBtn.addEventListener('click', () => this.disconnectWallet());
        this.castVoteBtn.addEventListener('click', () => this.castVote());
        this.refreshResultsBtn.addEventListener('click', () => this.loadResults());
    }

    loadTheme() {
        const savedTheme = localStorage.getItem('theme') || 'light';
        document.documentElement.setAttribute('data-theme', savedTheme);
        this.updateThemeIcon(savedTheme);
    }

    toggleTheme() {
        const currentTheme = document.documentElement.getAttribute('data-theme');
        const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', newTheme);
        localStorage.setItem('theme', newTheme);
        this.updateThemeIcon(newTheme);
    }

    updateThemeIcon(theme) {
        const icon = document.getElementById('theme-icon');
        icon.textContent = theme === 'dark' ? '●' : '○';
    }

    checkMobileSupport() {
        const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
        if (isMobile) {
            this.showMobileWarning();
        }
    }

    showMobileWarning() {
        const warningDiv = document.createElement('div');
        warningDiv.className = 'mobile-warning';
        warningDiv.innerHTML = `
            <div class="warning-content">
                <h3>رای‌گیری موبایل در دسترس نیست</h3>
                <p>رای‌گیری از طریق موبایل در حال حاضر پشتیبانی نمی‌شود. لطفاً از کامپیوتر دسکتاپ برای شرکت در رای‌گیری استفاده کنید.</p>
                <p>می‌خواهید به اضافه کردن پشتیبانی موبایل کمک کنید؟ <a href="https://github.com/therealaleph/ShinGiri" target="_blank">در پروژه مشارکت کنید</a></p>
            </div>
        `;
        
        const container = document.querySelector('.container');
        container.insertBefore(warningDiv, container.firstChild);
    }

    async checkMetaMaskStatus() {
        if (typeof window.ethereum !== 'undefined') {
            try {
                const chainId = await window.ethereum.request({ method: 'eth_chainId' });
                
                const accounts = await window.ethereum.request({ method: 'eth_accounts' });
                
                if (accounts.length > 0) {
                    this.provider = new ethers.providers.Web3Provider(window.ethereum);
                    this.signer = this.provider.getSigner();
                    
                    this.walletAddress.textContent = accounts[0];
                    this.walletInfo.style.display = 'block';
                    this.connectWalletBtn.style.display = 'none';
                    this.refreshConnectionBtn.style.display = 'none';
                    
                    this.contract = this.contract.connect(this.signer);
                    await this.checkNetworkAndEligibility();
                } else {
                }
            } catch (error) {
                if (error.code === -32603) {
                }
            }
        } else {
        }
    }

    async loadContract() {
        try {
            const contractABI = [
                "function getVoteOptions() view returns (tuple(string name, uint256 voteCount)[])",
                "function getVotingStatus() view returns (bool active, uint256 endTime, uint256 currentTime)",
                "function hasVoted(address) view returns (bool)",
                "function getVoterChoice(address) view returns (uint256)",
                "function getVotingQuestion() view returns (string)",
                "function getTotalVotes() view returns (uint256)"
            ];

            this.provider = new ethers.providers.JsonRpcProvider('http://localhost:8545');
            this.contract = new ethers.Contract(this.contractAddress, contractABI, this.provider);
        } catch (error) {
            console.error('Error loading contract:', error);
            this.showMessage('خطا در بارگذاری قرارداد. لطفاً مطمئن شوید که Hardhat در حال اجرا است.', 'error');
        }
    }

    async connectWallet() {
        try {
            
            if (typeof window.ethereum !== 'undefined') {
                let accounts = await window.ethereum.request({ method: 'eth_accounts' });
                
                if (accounts.length === 0) {
                    accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
                }
                
                if (accounts.length === 0) {
                    throw new Error('هیچ حسابی در دسترس نیست. لطفاً MetaMask را باز کنید و دوباره تلاش کنید.');
                }
                
                
                this.provider = new ethers.providers.Web3Provider(window.ethereum);
                this.signer = this.provider.getSigner();
                
                this.walletAddress.textContent = accounts[0];
                this.walletInfo.style.display = 'block';
                this.connectWalletBtn.style.display = 'none';
                this.refreshConnectionBtn.style.display = 'none';
                
                this.contract = this.contract.connect(this.signer);
                
                window.ethereum.on('chainChanged', (chainId) => {
                    this.checkNetworkAndEligibility();
                });
                
                this.showMessage('کیف پول با موفقیت متصل شد!', 'success');
                await this.checkNetworkAndEligibility();
            } else {
                this.showMessage('لطفاً MetaMask یا کیف پول Web3 دیگری نصب کنید.', 'error');
            }
        } catch (error) {
            console.error('Error connecting wallet:', error);
            
            if (error.code === 4001) {
                this.showMessage('اتصال رد شد. لطفاً دوباره تلاش کنید و اتصال را تأیید کنید.', 'error');
            } else if (error.code === -32603 || error.message.includes('No active wallet found')) {
                this.showMessage('MetaMask قفل است یا فعال نیست. لطفاً MetaMask را باز کنید و "تازه‌سازی اتصال" را کلیک کنید.', 'error');
                this.showRefreshButton();
            } else if (error.message.includes('locked')) {
                this.showMessage('MetaMask قفل است. لطفاً MetaMask را باز کنید و دوباره تلاش کنید.', 'error');
                this.showRefreshButton();
            } else {
                this.showMessage('خطا در اتصال کیف پول: ' + error.message, 'error');
            }
        }
    }

    showRefreshButton() {
        this.connectWalletBtn.style.display = 'none';
        this.refreshConnectionBtn.style.display = 'inline-block';
    }

    hideRefreshButton() {
        this.connectWalletBtn.style.display = 'inline-block';
        this.refreshConnectionBtn.style.display = 'none';
    }

    async refreshConnection() {
        this.hideRefreshButton();
        await this.checkMetaMaskStatus();
        if (this.signer) {
            this.showMessage('اتصال با موفقیت تازه‌سازی شد!', 'success');
        } else {
            this.showMessage('هنوز نمی‌توان اتصال برقرار کرد. لطفاً مطمئن شوید که MetaMask باز است.', 'error');
        }
    }

    async disconnectWallet() {
        this.signer = null;
        this.provider = new ethers.providers.JsonRpcProvider('http://localhost:8545');
        this.contract = new ethers.Contract(this.contractAddress, this.contract.interface, this.provider);
        
        this.walletInfo.style.display = 'none';
        this.connectWalletBtn.style.display = 'inline-block';
        this.refreshConnectionBtn.style.display = 'none';
        this.votingSection.style.display = 'none';
        
        this.showMessage('کیف پول قطع شد.', 'success');
    }

    async checkNetworkAndEligibility() {
        if (!this.signer) return;
        
        try {
            const network = await this.provider.getNetwork();
            
            // Convert chainId to number for comparison
            const chainId = typeof network.chainId === 'bigint' ? Number(network.chainId) : network.chainId;
            
            if (chainId !== 1337) {
                const networkName = network.name || `شبکه ${chainId}`;
                this.showMessage(`❌ شبکه اشتباه! شما روی ${networkName} هستید. لطفاً به شبکه Hardhat Local (شناسه: 1337) تغییر دهید.`, 'error');
                this.votingSection.style.display = 'none';
                return;
            }
            
            await this.checkVotingEligibility();
        } catch (error) {
            console.error('Error checking network:', error);
            this.showMessage('❌ خطای شبکه! لطفاً به شبکه Hardhat Local (شناسه: 1337) تغییر دهید.', 'error');
            this.votingSection.style.display = 'none';
        }
    }

    async checkVotingEligibility() {
        if (!this.signer) return;
        
        try {
            // First check voting status
            const [isActive, endTime, currentTime] = await this.contract.getVotingStatus();
            const statusElement = document.getElementById('votingStatus');
            const statusText = document.getElementById('statusText');
            
            if (isActive) {
                statusElement.className = 'status active';
                statusText.textContent = 'رای‌گیری فعال است!';
            } else {
                statusElement.className = 'status inactive';
                statusText.textContent = 'رای‌گیری فعال نیست';
                this.votingSection.style.display = 'none';
                return;
            }
            
            const address = await this.signer.getAddress();
            const hasVoted = await this.contract.hasVoted(address);
            
            if (hasVoted) {
                const voterChoice = await this.contract.getVoterChoice(address);
                const options = await this.contract.getVoteOptions();
                const chosenOption = options[voterChoice].name;
                this.showMessage(`شما قبلاً برای "${chosenOption}" رای داده‌اید!`, 'error');
                this.votingSection.style.display = 'none';
            } else {
                this.votingSection.style.display = 'block';
                await this.loadVoteOptions();
            }
        } catch (error) {
            console.error('Error checking voting eligibility:', error);
            this.showMessage('خطا در بررسی وضعیت رای‌گیری. لطفاً دوباره تلاش کنید.', 'error');
        }
    }

    async loadVoteOptions() {
        try {
            const options = await this.contract.getVoteOptions();
            
            // Set Persian question
            this.votingQuestion.textContent = "جمهوری اسلامی:";
            this.voteOptions.innerHTML = '';
            
            // Options are already in Persian from contract
            const persianOptions = {
                'نه': 'نه',
                'خیر': 'خیر'
            };
            
            options.forEach((option, index) => {
                const persianName = persianOptions[option.name] || option.name;
                const optionDiv = document.createElement('div');
                optionDiv.className = 'vote-option';
                optionDiv.innerHTML = `
                    <div class="option-name">${persianName}</div>
                    <div class="option-votes">${option.voteCount} رای</div>
                `;
                optionDiv.onclick = () => this.selectOption(index, optionDiv);
                this.voteOptions.appendChild(optionDiv);
            });
            
        } catch (error) {
            console.error('Error loading vote options:', error);
            this.showMessage('خطا در بارگذاری گزینه‌های رای‌گیری.', 'error');
        }
    }

    selectOption(index, element) {
        document.querySelectorAll('.vote-option').forEach(opt => opt.classList.remove('selected'));
        element.classList.add('selected');
        this.selectedOption = index;
        this.castVoteBtn.disabled = false;
    }

    async castVote() {
        if (this.selectedOption === null) {
            this.showMessage('لطفاً ابتدا یک گزینه انتخاب کنید.', 'error');
            return;
        }

        if (!this.signer) {
            this.showMessage('لطفاً ابتدا کیف پول خود را متصل کنید.', 'error');
            return;
        }

        // Additional check to ensure signer is from MetaMask, not default provider
        if (this.signer.provider && this.signer.provider.connection && this.signer.provider.connection.url === 'http://localhost:8545') {
            this.showMessage('لطفاً ابتدا کیف پول خود را متصل کنید.', 'error');
            return;
        }

        if (!this.turnstileToken) {
            this.showMessage('لطفاً ابتدا Turnstile را تکمیل کنید.', 'error');
            return;
        }

        try {
            this.showLoading(true);
            this.castVoteBtn.disabled = true;

            const address = await this.signer.getAddress();
            
            // Create message that matches contract format exactly
            let message;
            if (this.selectedOption === 0) {
                message = `Voting for option 0 by ${address}`;
            } else if (this.selectedOption === 1) {
                message = `Voting for option 1 by ${address}`;
            } else {
                message = `Voting for option ${this.selectedOption} by ${address}`;
            }
            const signature = await this.signer.signMessage(message);
            
            let response;
            let lastError;
            
            for (let attempt = 1; attempt <= 3; attempt++) {
                try {
            response = await fetch(this.relayerEndpoint, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                        },
                        body: JSON.stringify({
                            voter: address,
                            optionIndex: this.selectedOption,
                            signature: signature,
                            message: message,
                            turnstileToken: this.turnstileToken
                        })
                    });
                    break;
                } catch (error) {
                    lastError = error;
                    if (attempt < 3) {
                        await new Promise(resolve => setTimeout(resolve, attempt * 1000));
                    }
                }
            }
            
            if (!response) {
                throw lastError || new Error('Failed to connect to relayer after 3 attempts');
            }

            const result = await response.json();

            if (result.success) {
                this.showMessage('رای شما با موفقیت ثبت شد!', 'success');
                await this.loadVoteOptions();
                await this.loadResults();
                this.votingSection.style.display = 'none';
            } else {
                this.showMessage('خطا در ثبت رای: ' + result.error, 'error');
            }

        } catch (error) {
            console.error('Error casting vote:', error);
            this.showMessage('خطا در ثبت رای: ' + error.message, 'error');
        } finally {
            this.showLoading(false);
            this.castVoteBtn.disabled = false;
        }
    }

    async loadResults() {
        try {
            const response = await fetch('/api/results');
            const data = await response.json();
            
            if (data.success) {
                this.results.innerHTML = '';
                
                // Display the question
                const questionDiv = document.createElement('div');
                questionDiv.className = 'question-display';
                questionDiv.innerHTML = `
                    <h3>سوال: ${data.question}</h3>
                `;
                this.results.appendChild(questionDiv);
                
                const totalVotes = parseInt(data.totalVotes);
                
                data.options.forEach(option => {
                    const voteCount = parseInt(option.voteCount);
                    const percentage = totalVotes > 0 ? Math.round((voteCount / totalVotes) * 100) : 0;
                    
                    const resultDiv = document.createElement('div');
                    resultDiv.className = 'result-item';
                    resultDiv.innerHTML = `
                        <div class="result-name">${option.name}</div>
                        <div class="result-votes">${voteCount}</div>
                        <div class="result-percentage">${percentage}%</div>
                        <div class="result-bar">
                            <div class="result-bar-fill" style="width: ${percentage}%"></div>
                        </div>
                    `;
                    this.results.appendChild(resultDiv);
                });
                
                const totalDiv = document.createElement('div');
                totalDiv.className = 'result-total';
                totalDiv.innerHTML = `
                    <div class="total-label">کل آرا</div>
                    <div class="total-count">${totalVotes}</div>
                `;
                this.results.appendChild(totalDiv);
                
                this.resultsSection.style.display = 'block';
            }
        } catch (error) {
            console.error('Error loading results:', error);
        }
    }

    startAutoRefresh() {
        setInterval(() => {
            this.loadResults();
        }, 5000);
    }

    showLoading(show) {
        this.loading.style.display = show ? 'block' : 'none';
    }

    showMessage(text, type) {
        this.message.innerHTML = `<div class="${type}">${text}</div>`;
        this.message.style.display = 'block';
        
        const timeout = type === 'success' ? 5000 : type === 'info' ? 8000 : 0;
        if (timeout > 0) {
            setTimeout(() => {
                this.message.style.display = 'none';
            }, timeout);
        }
    }
}

// Turnstile callback
function onTurnstileSuccess(token) {
    if (window.persianApp) {
        window.persianApp.turnstileToken = token;
    }
}

// Initialize when ethers is loaded
function initApp() {
    if (typeof ethers !== 'undefined') {
        window.persianApp = new PersianVotingApp();
    } else {
        console.error('Ethers not loaded');
    }
}

// Start the app
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
} else {
    initApp();
}

// Make toggleTheme globally available
window.toggleTheme = function() {
    if (window.persianApp) {
        window.persianApp.toggleTheme();
    }
};
