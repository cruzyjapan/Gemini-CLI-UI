import { promises as fs } from 'fs';
import path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

/**
 * Define available tools in OpenAI function calling format
 */
export const availableTools = [
    {
        type: 'function',
        function: {
            name: 'write_file',
            description: 'Create or overwrite a file with the given content. Use this to create new files or completely replace existing files.',
            parameters: {
                type: 'object',
                properties: {
                    file_path: {
                        type: 'string',
                        description: 'The absolute or relative path to the file to write'
                    },
                    content: {
                        type: 'string',
                        description: 'The content to write to the file'
                    }
                },
                required: ['file_path', 'content']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'read_file',
            description: 'Read the contents of a file',
            parameters: {
                type: 'object',
                properties: {
                    file_path: {
                        type: 'string',
                        description: 'The absolute or relative path to the file to read'
                    }
                },
                required: ['file_path']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'list_directory',
            description: 'List files and directories in a given path',
            parameters: {
                type: 'object',
                properties: {
                    directory_path: {
                        type: 'string',
                        description: 'The path to the directory to list'
                    }
                },
                required: ['directory_path']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'execute_command',
            description: 'Execute a shell command. Use with caution. Returns stdout and stderr.',
            parameters: {
                type: 'object',
                properties: {
                    command: {
                        type: 'string',
                        description: 'The shell command to execute'
                    },
                    cwd: {
                        type: 'string',
                        description: 'The working directory to execute the command in (optional)'
                    }
                },
                required: ['command']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'search_files',
            description: 'Search for text within files using grep-like functionality',
            parameters: {
                type: 'object',
                properties: {
                    pattern: {
                        type: 'string',
                        description: 'The text pattern to search for'
                    },
                    directory: {
                        type: 'string',
                        description: 'The directory to search in'
                    },
                    file_pattern: {
                        type: 'string',
                        description: 'File pattern to match (e.g., "*.js", "*.py")'
                    }
                },
                required: ['pattern', 'directory']
            }
        }
    }
];

/**
 * Execute a tool call
 * @param {string} toolName - Name of the tool to execute
 * @param {object} args - Arguments for the tool
 * @param {string} projectPath - Current project path
 * @returns {Promise<object>} - Result of the tool execution
 */
export async function executeTool(toolName, args, projectPath) {
    console.log(`🔧 Executing tool: ${toolName}`, args);

    try {
        switch (toolName) {
            case 'write_file':
                return await writeFile(args.file_path, args.content, projectPath);

            case 'read_file':
                return await readFile(args.file_path, projectPath);

            case 'list_directory':
                return await listDirectory(args.directory_path, projectPath);

            case 'execute_command':
                return await executeCommand(args.command, args.cwd || projectPath);

            case 'search_files':
                return await searchFiles(args.pattern, args.directory, args.file_pattern, projectPath);

            default:
                return {
                    success: false,
                    error: `Unknown tool: ${toolName}`
                };
        }
    } catch (error) {
        console.error(`❌ Tool execution error (${toolName}):`, error);
        return {
            success: false,
            error: error.message
        };
    }
}

/**
 * Write content to a file
 */
async function writeFile(filePath, content, projectPath) {
    try {
        const absolutePath = path.isAbsolute(filePath)
            ? filePath
            : path.join(projectPath, filePath);

        // Ensure directory exists
        await fs.mkdir(path.dirname(absolutePath), { recursive: true });

        // Write file
        await fs.writeFile(absolutePath, content, 'utf8');

        console.log(`✅ File written: ${absolutePath}`);

        return {
            success: true,
            message: `File written successfully: ${filePath}`,
            path: absolutePath
        };
    } catch (error) {
        return {
            success: false,
            error: `Failed to write file: ${error.message}`
        };
    }
}

/**
 * Read a file's contents
 */
async function readFile(filePath, projectPath) {
    try {
        const absolutePath = path.isAbsolute(filePath)
            ? filePath
            : path.join(projectPath, filePath);

        const content = await fs.readFile(absolutePath, 'utf8');

        return {
            success: true,
            content: content,
            path: absolutePath
        };
    } catch (error) {
        return {
            success: false,
            error: `Failed to read file: ${error.message}`
        };
    }
}

/**
 * List directory contents
 */
async function listDirectory(dirPath, projectPath) {
    try {
        const absolutePath = path.isAbsolute(dirPath)
            ? dirPath
            : path.join(projectPath, dirPath);

        const entries = await fs.readdir(absolutePath, { withFileTypes: true });

        const items = entries.map(entry => ({
            name: entry.name,
            type: entry.isDirectory() ? 'directory' : 'file',
            path: path.join(absolutePath, entry.name)
        }));

        return {
            success: true,
            items: items,
            count: items.length
        };
    } catch (error) {
        return {
            success: false,
            error: `Failed to list directory: ${error.message}`
        };
    }
}

/**
 * Execute a shell command
 */
async function executeCommand(command, cwd) {
    try {
        const { stdout, stderr } = await execAsync(command, {
            cwd,
            timeout: 30000 // 30 second timeout
        });

        return {
            success: true,
            stdout: stdout,
            stderr: stderr,
            command: command
        };
    } catch (error) {
        return {
            success: false,
            error: error.message,
            stdout: error.stdout || '',
            stderr: error.stderr || '',
            command: command
        };
    }
}

/**
 * Search for text in files
 */
async function searchFiles(pattern, directory, filePattern, projectPath) {
    try {
        const absolutePath = path.isAbsolute(directory)
            ? directory
            : path.join(projectPath, directory);

        // Use grep command for searching
        const grepCmd = filePattern
            ? `grep -r -n "${pattern}" --include="${filePattern}" "${absolutePath}"`
            : `grep -r -n "${pattern}" "${absolutePath}"`;

        const { stdout, stderr } = await execAsync(grepCmd, {
            timeout: 10000
        }).catch(err => {
            // grep returns exit code 1 when no matches found
            if (err.code === 1) {
                return { stdout: '', stderr: '' };
            }
            throw err;
        });

        const matches = stdout.split('\n').filter(line => line.trim());

        return {
            success: true,
            matches: matches,
            count: matches.length,
            pattern: pattern
        };
    } catch (error) {
        return {
            success: false,
            error: `Search failed: ${error.message}`
        };
    }
}
