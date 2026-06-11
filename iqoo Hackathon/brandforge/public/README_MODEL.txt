📥 PLACE YOUR GEMMA MODEL HERE!

You have two options to load your Gemma `.task` file:

Option 1: Drag & Drop (Easiest)
-------------------------------
Just open the BrandForge app in your browser, go to the "Profile" screen, and Drag & Drop your `.task` file directly into the dotted upload box. It loads instantly directly from your hard drive via standard browser File APIs!

Option 2: Serving Locally (Offline-Ready)
----------------------------------------
1. Copy your `.task` model file and paste it directly into this folder:
   `brandforge/public/gemma-2b-it-gpu.task`

2. In the setup screen under "Or load from Pre-Compiled CDN", change the URL to:
   `/gemma-2b-it-gpu.task`

3. Click "Fetch Weights". Vite will serve it locally from your own computer, and it will load blazingly fast without needing any network or internet connection!
