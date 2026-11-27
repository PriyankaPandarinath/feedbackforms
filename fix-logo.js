const fs = require('fs');
const path = require('path');

// This is the path to the original NNRG logo that was previously hardcoded
const originalLogoPath = 'C:\\Users\\malla\\.gemini\\antigravity-ide\\brain\\9860363b-b7d4-41c0-8088-0be2e2ad3371\\media__1784268319147.png';
const targetPath = path.join(__dirname, 'logo.png');

if (fs.existsSync(originalLogoPath)) {
    fs.copyFileSync(originalLogoPath, targetPath);
    console.log("✅ Success! The NNRG logo has been copied to your project folder.");
} else {
    console.log("❌ Could not find the original logo file on your system.");
    console.log("Please manually download your NNRG logo and save it as 'logo.png' in this directory.");
}
