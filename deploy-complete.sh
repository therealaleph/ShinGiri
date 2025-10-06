#!/bin/bash

echo "Starting complete deployment process..."

echo "Stopping existing processes..."
pkill -f "node server.js" 2>/dev/null || true
pkill -f "hardhat node" 2>/dev/null || true
sleep 3

echo "Deleting existing database..."
rm -f /home/ubuntu/voting/votes.db
echo "Database deleted"

echo "Cleaning and rebuilding contract..."
cd /home/ubuntu/voting
rm -rf artifacts/ cache/ 2>/dev/null || true
npx hardhat clean > /dev/null 2>&1
npx hardhat compile > /dev/null 2>&1
echo "Contract rebuilt"

echo "Starting Hardhat node..."
npx hardhat node > hardhat.log 2>&1 &
HARDHAT_PID=$!
echo "Hardhat PID: $HARDHAT_PID"

echo "Waiting for Hardhat to start..."
sleep 8

echo "Deploying Persian Voting contract (Final Version)..."
DEPLOY_OUTPUT=$(npx hardhat run scripts/deploy-persian-final.js --network localhost 2>&1)

CONTRACT_ADDRESS=$(echo "$DEPLOY_OUTPUT" | grep "Contract Address:" | tail -1 | cut -d' ' -f3)
if [ -z "$CONTRACT_ADDRESS" ]; then
    echo "❌ Failed to get contract address from deployment"
    echo "Deployment output:"
    echo "$DEPLOY_OUTPUT"
    exit 1
fi

echo "Contract deployed at: $CONTRACT_ADDRESS"

echo "Setting CONTRACT_ADDRESS environment variable..."
export CONTRACT_ADDRESS="$CONTRACT_ADDRESS"

echo "Updating contract address in .env file..."
if [ -f .env ]; then
    # Update existing .env file
    if grep -q "VITE_CONTRACT_ADDRESS" .env; then
        sed -i "s/VITE_CONTRACT_ADDRESS=.*/VITE_CONTRACT_ADDRESS=$CONTRACT_ADDRESS/" .env
    else
        echo "VITE_CONTRACT_ADDRESS=$CONTRACT_ADDRESS" >> .env
    fi
else
    # Create new .env file with contract address
    echo "VITE_CONTRACT_ADDRESS=$CONTRACT_ADDRESS" > .env
fi

echo "Injecting contract address into HTML..."
WEBSITE_URL=${WEBSITE_URL:-"https://blockchainelections.aleph.wtf"}
sed -i "s|<script src=\"app.js|<script>window.VITE_CONTRACT_ADDRESS = '$CONTRACT_ADDRESS';</script><script>window.WEBSITE_URL = '$WEBSITE_URL';</script><script src=\"app.js|" index.html

echo "Building frontend with updated contract address..."
npm run build
echo "Frontend built successfully"

echo "Stopping existing server..."
pkill -f "node server.js" 2>/dev/null || true
sleep 2

echo "Starting voting server with CONTRACT_ADDRESS=$CONTRACT_ADDRESS..."
CONTRACT_ADDRESS="$CONTRACT_ADDRESS" node server.js > production.log 2>&1 &
SERVER_PID=$!
echo "Server PID: $SERVER_PID"

echo "Waiting for server to start..."
sleep 5

echo "Testing API health..."
for i in {1..5}; do
    HEALTH_RESPONSE=$(curl -s https://blockchainelections.aleph.wtf/api/health 2>/dev/null)
    if echo "$HEALTH_RESPONSE" | grep -q "healthy"; then
        echo "API is healthy"
        echo "Health response: $HEALTH_RESPONSE"
        break
    else
        echo "Attempt $i/5: API not ready yet..."
        sleep 2
    fi
done

if ! echo "$HEALTH_RESPONSE" | grep -q "healthy"; then
    echo "❌ API health check failed after 5 attempts"
    echo "Response: $HEALTH_RESPONSE"
    echo "Server logs:"
    tail -10 production.log
    exit 1
fi

echo "Testing voting results..."
RESULTS_RESPONSE=$(curl -s https://blockchainelections.aleph.wtf/api/results 2>/dev/null)
echo "Results: $RESULTS_RESPONSE"

echo ""
echo "Deployment complete!"
echo "Summary:"
echo "  - Contract Address: $CONTRACT_ADDRESS"
echo "  - Server PID: $SERVER_PID"
echo "  - Hardhat PID: $HARDHAT_PID"
echo "  - Frontend: https://blockchainelections.aleph.wtf"
echo "  - API Health: https://blockchainelections.aleph.wtf/api/health"
echo ""
echo "To stop all services:"
echo "  pkill -f 'node server.js' && pkill -f 'hardhat node'"
echo ""
echo "Ready for testing at: https://blockchainelections.aleph.wtf"
