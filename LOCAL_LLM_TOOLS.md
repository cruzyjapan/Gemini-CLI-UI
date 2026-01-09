# Local LLM Tool Calling Support

## Overview

The Gemini CLI UI now supports **tool calling (function calling)** with local LLMs! This means your local models can now create files, run commands, and perform actions just like Gemini does.

## 🎯 Recommended Models

### Best Models for Function Calling:

1. **Hermes 2 Pro** (⭐ Recommended)
   - Models: 
     - `NousResearch/Hermes-2-Pro-Llama-3-8B`
     - `NousResearch/Hermes-2-Pro-Mistral-7B`
   - Specifically trained for function calling
   - Excellent tool use accuracy
   - Download: [HuggingFace](https://huggingface.co/NousResearch)

2. **Functionary**
   - Models:
     - `meetkai/functionary-small-v2.5` (7B)
     - `meetkai/functionary-medium-v2.5` (34B)
   - Purpose-built for function calling
   - Very reliable tool execution
   - Download: [HuggingFace](https://huggingface.co/meetkai)

3. **Llama 3.1/3.2/3.3**
   - Meta's official models with native tool support
   - Models: 8B, 70B, 405B variants
   - Works well with llamacpp
   - Download: [Meta Llama](https://llama.meta.com/)

4. **Qwen 2.5**
   - Alibaba's Qwen models
   - Good function calling support
   - Available in multiple sizes

## 🛠️ Available Tools

Your local LLM can now use these tools:

### 1. **write_file**
Create or overwrite files
```
Example: "Create an HTML file called index.html with a hello world page"
```

### 2. **read_file**
Read file contents
```
Example: "Read the contents of package.json"
```

### 3. **list_directory**
List files and folders
```
Example: "Show me all files in the src directory"
```

### 4. **execute_command**
Run shell commands
```
Example: "Run npm install"
```

### 5. **search_files**
Search for text in files
```
Example: "Find all files containing 'TODO' in the src folder"
```

## 📋 Setup Instructions

### Option 1: Using LlamaCPP Server

1. **Download a compatible model** (e.g., Hermes-2-Pro)
   ```bash
   # Download GGUF format from HuggingFace
   ```

2. **Start llamacpp server**
   ```bash
   ./llama-server \
     --model path/to/hermes-2-pro.gguf \
     --host 0.0.0.0 \
     --port 8080 \
     --ctx-size 4096 \
     --n-gpu-layers 35
   ```

3. **Configure in Gemini CLI UI**
   - Open Settings
   - Select "Local LLM (OpenAI Compatible)"
   - Base URL: `http://localhost:8080/v1/chat/completions`
   - Model Name: `hermes-2-pro` (or your model name)
   - Save settings

### Option 2: Using LlamaFile

1. **Download a llamafile** with function calling support
   ```bash
   # Download from Mozilla's llamafile releases
   wget https://huggingface.co/.../hermes-2-pro.llamafile
   chmod +x hermes-2-pro.llamafile
   ```

2. **Run the llamafile**
   ```bash
   ./hermes-2-pro.llamafile --server --port 8080
   ```

3. **Configure in UI** (same as above)

### Option 3: Using Ollama (with OpenAI compatibility)

1. **Pull a compatible model**
   ```bash
   ollama pull hermes2-pro
   ```

2. **Enable OpenAI API compatibility**
   ```bash
   # Ollama exposes OpenAI-compatible API on port 11434
   ```

3. **Configure in UI**
   - Base URL: `http://localhost:11434/v1/chat/completions`
   - Model Name: `hermes2-pro`

## 🔍 How It Works

1. **User Request**: You ask the LLM to perform an action
   ```
   "Create a Python script that prints hello world"
   ```

2. **Tool Call**: The LLM decides to use the `write_file` tool
   ```json
   {
     "name": "write_file",
     "arguments": {
       "file_path": "hello.py",
       "content": "print('Hello, World!')"
     }
   }
   ```

3. **Execution**: The server executes the tool
   ```
   ✅ File written: hello.py
   ```

4. **Response**: The LLM receives the result and responds
   ```
   "I've created a Python script called hello.py that prints 'Hello, World!'"
   ```

## 🎨 Example Prompts

Try these with your local LLM:

- **File Creation**: "Create an HTML page with a contact form"
- **Code Generation**: "Write a JavaScript function to sort an array and save it to utils.js"
- **Project Setup**: "Create a basic Express.js server in server.js"
- **File Reading**: "Read the README.md file and summarize it"
- **Search**: "Find all TODO comments in my JavaScript files"
- **Commands**: "Run npm test and show me the results"

## ⚙️ Configuration Tips

### For Best Results:

1. **Use a model trained for function calling** (Hermes, Functionary, Llama 3.1+)
2. **Allocate enough context** (4096+ tokens recommended)
3. **Use GPU acceleration** if available (faster responses)
4. **Set appropriate temperature** (0.7 is default, lower for more deterministic tool use)

### Troubleshooting:

**Model doesn't use tools?**
- Make sure you're using a function-calling capable model
- Check that the model is loaded correctly
- Verify the OpenAI API compatibility

**Tools execute but no response?**
- Check server logs for errors
- Ensure the model has enough context window
- Try a simpler prompt first

**Connection timeout?**
- Verify the base URL is correct
- Check if the server is running
- Try accessing the URL directly in a browser

## 🔒 Security Notes

- Tool execution happens on your local machine
- Be cautious with the `execute_command` tool
- Review what the LLM wants to do before confirming (if YOLO mode is off)
- Local LLMs run entirely on your hardware (no data sent to external servers)

## 📊 Performance Comparison

| Model | Size | Tool Accuracy | Speed | Memory |
|-------|------|---------------|-------|--------|
| Hermes-2-Pro-Llama-3-8B | 8B | ⭐⭐⭐⭐⭐ | Fast | 6-8GB |
| Functionary-small-v2.5 | 7B | ⭐⭐⭐⭐⭐ | Fast | 6-8GB |
| Llama-3.1-8B | 8B | ⭐⭐⭐⭐ | Fast | 6-8GB |
| Hermes-2-Pro-Mistral-7B | 7B | ⭐⭐⭐⭐⭐ | Very Fast | 5-7GB |

## 🚀 Next Steps

1. Download a compatible model
2. Start your local LLM server
3. Configure the settings in Gemini CLI UI
4. Try creating a file with a simple prompt
5. Enjoy AI-powered coding with complete privacy!

---

**Need Help?** Check the server console logs for detailed information about tool execution and any errors.
