// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

contract PersianVotingV3 {
    struct VoteOption {
        string name;
        uint256 voteCount;
    }
    
    address public owner;
    address public relayer;
    bool public votingActive;
    uint256 public votingEndTime;
    string public votingQuestion;
    
    VoteOption[] public voteOptions;
    mapping(address => bool) public hasVoted;
    mapping(bytes32 => bool) public usedSignatures;
    mapping(address => uint256) public voterChoice;
    
    event VoteCast(address indexed voter, uint256 optionIndex, uint256 timestamp);
    event OptionAdded(string name, uint256 index);
    event VotingStarted(uint256 endTime);
    event VotingEnded();

    constructor() {
        owner = msg.sender;
        relayer = msg.sender;
        votingActive = false;
        votingQuestion = "Islamic Republic:";
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner can call this function");
        _;
    }

    modifier onlyRelayer() {
        require(msg.sender == relayer, "Only relayer can call this function");
        _;
    }

    function setRelayer(address _relayer) public onlyOwner {
        relayer = _relayer;
    }

    function setVotingQuestion(string memory _question) public onlyOwner {
        votingQuestion = _question;
    }

    function addVoteOption(string memory _name) public onlyOwner {
        require(!votingActive, "Cannot add options while voting is active");
        voteOptions.push(VoteOption(_name, 0));
        emit OptionAdded(_name, voteOptions.length - 1);
    }

    function startVoting(uint256 _durationInDays) public onlyOwner {
        require(!votingActive, "Voting is already active");
        require(voteOptions.length > 0, "No options added yet");
        votingActive = true;
        votingEndTime = block.timestamp + (_durationInDays * 1 days);
        emit VotingStarted(votingEndTime);
    }

    function endVoting() public onlyOwner {
        require(votingActive, "Voting is not active");
        votingActive = false;
        emit VotingEnded();
    }

    function voteForOption(uint256 _optionIndex, address _voter, bytes memory _signature, string memory _message) public onlyRelayer {
        require(votingActive, "Voting is not active");
        require(block.timestamp < votingEndTime, "Voting has ended");
        require(_optionIndex < voteOptions.length, "Invalid option index");
        require(!hasVoted[_voter], "Already voted");
        
        // Verify that the message contains the correct voter and option
        require(verifyMessageContent(_message, _voter, _optionIndex), "Message content verification failed");
        
        // Verify the signature using Ethereum signed message format
        // Use the standard Ethereum signed message hash that matches ethers.js behavior
        bytes32 messageHash = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n", uintToString(bytes(_message).length), _message));
        address signer = recoverSigner(messageHash, _signature);
        require(signer == _voter, "Invalid signature");
        
        // Prevent replay attacks
        bytes32 signatureHash = keccak256(_signature);
        require(!usedSignatures[signatureHash], "Signature already used");
        usedSignatures[signatureHash] = true;

        voteOptions[_optionIndex].voteCount++;
        hasVoted[_voter] = true;
        voterChoice[_voter] = _optionIndex;
        
        emit VoteCast(_voter, _optionIndex, block.timestamp);
    }

    function recoverSigner(bytes32 _messageHash, bytes memory _signature) internal pure returns (address) {
        (bytes32 r, bytes32 s, uint8 v) = splitSignature(_signature);
        return ecrecover(_messageHash, v, r, s);
    }
    
    function splitSignature(bytes memory sig) internal pure returns (bytes32 r, bytes32 s, uint8 v) {
        require(sig.length == 65, "Invalid signature length");
        assembly {
            r := mload(add(sig, 32))
            s := mload(add(sig, 64))
            v := byte(0, mload(add(sig, 96)))
        }
        return (r, s, v);
    }

    function uintToString(uint256 value) internal pure returns (string memory) {
        if (value == 0) {
            return "0";
        }
        uint256 temp = value;
        uint256 digits;
        while (temp != 0) {
            digits++;
            temp /= 10;
        }
        bytes memory buffer = new bytes(digits);
        while (value != 0) {
            digits -= 1;
            buffer[digits] = bytes1(uint8(48 + uint256(value % 10)));
            value /= 10;
        }
        return string(buffer);
    }

    function addressToString(address _addr) internal pure returns (string memory) {
        bytes32 value = bytes32(uint256(uint160(_addr)));
        bytes memory alphabet = "0123456789abcdef";
        bytes memory str = new bytes(42);
        str[0] = '0';
        str[1] = 'x';
        for (uint256 i = 0; i < 20; i++) {
            str[2+i*2] = alphabet[uint8(value[i + 12] >> 4)];
            str[3+i*2] = alphabet[uint8(value[i + 12] & 0x0f)];
        }
        return string(str);
    }
    
    // Simple approach: Accept the exact message that was signed and verify it contains the correct address and option
    function verifyMessageContent(string memory _message, address _voter, uint256 _optionIndex) internal pure returns (bool) {
        bytes memory messageBytes = bytes(_message);
        bytes memory expectedPrefix;
        
        if (_optionIndex == 0) {
            expectedPrefix = bytes("Voting for option 0 by ");
        } else if (_optionIndex == 1) {
            expectedPrefix = bytes("Voting for option 1 by ");
        } else {
            expectedPrefix = bytes(abi.encodePacked("Voting for option ", uintToString(_optionIndex), " by "));
        }
        
        // Check if message starts with expected prefix
        if (messageBytes.length < expectedPrefix.length + 42) return false; // 42 = address length
        
        for (uint256 i = 0; i < expectedPrefix.length; i++) {
            if (messageBytes[i] != expectedPrefix[i]) return false;
        }
        
        // Extract address from message
        bytes memory addressBytes = new bytes(42);
        for (uint256 i = 0; i < 42; i++) {
            addressBytes[i] = messageBytes[expectedPrefix.length + i];
        }
        
        // Convert address bytes to address and compare
        address extractedAddress = parseAddress(string(addressBytes));
        return extractedAddress == _voter;
    }
    
    function parseAddress(string memory _addressString) internal pure returns (address) {
        bytes memory addressBytes = bytes(_addressString);
        require(addressBytes.length == 42, "Invalid address length");
        require(addressBytes[0] == '0' && addressBytes[1] == 'x', "Invalid address prefix");
        
        uint160 result = 0;
        for (uint256 i = 2; i < 42; i++) {
            uint8 digit = uint8(addressBytes[i]);
            uint8 value;
            if (digit >= 48 && digit <= 57) {
                value = digit - 48; // 0-9
            } else if (digit >= 65 && digit <= 70) {
                value = digit - 55; // A-F
            } else if (digit >= 97 && digit <= 102) {
                value = digit - 87; // a-f
            } else {
                revert("Invalid hex character");
            }
            result = result * 16 + value;
        }
        return address(result);
    }
    
    function getVoteOptions() public view returns (VoteOption[] memory) {
        return voteOptions;
    }

    function getVoteCount(uint256 _optionIndex) public view returns (uint256) {
        require(_optionIndex < voteOptions.length, "Invalid option index");
        return voteOptions[_optionIndex].voteCount;
    }

    function getVotingStatus() public view returns (bool active, uint256 endTime, uint256 currentTime) {
        return (votingActive, votingEndTime, block.timestamp);
    }

    function getVotingQuestion() public view returns (string memory) {
        return votingQuestion;
    }

    function getTotalVotes() public view returns (uint256) {
        uint256 total = 0;
        for (uint256 i = 0; i < voteOptions.length; i++) {
            total += voteOptions[i].voteCount;
        }
        return total;
    }

    function getVoterChoice(address _voter) public view returns (uint256) {
        require(hasVoted[_voter], "Voter has not cast a vote");
        return voterChoice[_voter];
    }
}
