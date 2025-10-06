const hre = require("hardhat");

async function main() {
    console.log("🚀 Deploying Persian Voting Contract (Final Version)...");
    
    const [deployer] = await hre.ethers.getSigners();
    console.log("Deploying contracts with the account:", deployer.address);

    // Deploy a dummy contract first to use up the first address
    console.log("Deploying dummy contract to use up first address...");
    const Dummy = await hre.ethers.getContractFactory("PersianVotingV3");
    const dummy = await Dummy.deploy();
    await dummy.waitForDeployment();
    console.log("Dummy contract deployed to:", await dummy.getAddress());

    // Now deploy the real contract
    console.log("Deploying real PersianVotingV3 contract...");
    const PersianVotingV3 = await hre.ethers.getContractFactory("PersianVotingV3");
    const persianVotingV3 = await PersianVotingV3.deploy();
    await persianVotingV3.waitForDeployment();

    const contractAddress = await persianVotingV3.getAddress();
    console.log("PersianVotingV3 deployed to:", contractAddress);

    // Add vote options
    console.log("Adding vote options...");
    await persianVotingV3.addVoteOption("نه");
    await persianVotingV3.addVoteOption("خیر");
    console.log("Vote options added!");

    // Start voting for 7 days
    console.log("Starting voting for 7 days...");
    await persianVotingV3.startVoting(7);
    console.log("Voting started!");

    // Verify voting status
    const [isActive, endTime, currentTime] = await persianVotingV3.getVotingStatus();
    console.log("Voting Status:");
    console.log("- Active:", isActive);
    console.log("- End Time:", new Date(Number(endTime) * 1000));
    console.log("- Current Time:", new Date(Number(currentTime) * 1000));

    console.log("✅ Persian Voting V3 Contract deployed and configured!");
    console.log("Contract Address:", contractAddress);
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });
