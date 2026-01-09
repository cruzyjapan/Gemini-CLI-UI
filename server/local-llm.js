import fetch from 'node-fetch';
import sessionManager from './sessionManager.js';
import { availableTools, executeTool } from './local-llm-tools.js';

let activeLocalLLMRequests = new Map(); // Track active requests by session ID

/**
 * Query a local LLM using OpenAI-compatible API
 * @param {string} command - User's message
 * @param {object} options - Configuration options
 * @param {WebSocket} ws - WebSocket connection
 */
async function queryLocalLLM(command, options = {}, ws) {
  return new Promise(async (resolve, reject) => {
    const { sessionId, projectPath, cwd, localLLMConfig } = options;
    let capturedSessionId = sessionId;
    let sessionCreatedSent = false;
    let fullResponse = '';

    // Validate local LLM configuration
    if (!localLLMConfig || !localLLMConfig.baseUrl) {
      ws.send(JSON.stringify({
        type: 'gemini-error',
        error: 'Local LLM configuration is missing. Please configure the Base URL in Settings.'
      }));
      reject(new Error('Missing Local LLM configuration'));
      return;
    }

    const { baseUrl, apiKey, modelName } = localLLMConfig;
    const model = modelName || 'local-model';

    // Build messages array from session history
    const messages = [];

    if (sessionId) {
      const session = sessionManager.getSession(sessionId);
      if (session && session.messages && session.messages.length > 0) {
        // Add conversation history (last 10 messages for context)
        const recentMessages = session.messages.slice(-10);
        for (const msg of recentMessages) {
          messages.push({
            role: msg.role,
            content: msg.content
          });
        }
      }
    }

    // Add current user message
    messages.push({
      role: 'user',
      content: command
    });

    // Save user message to session
    if (command && capturedSessionId) {
      sessionManager.addMessage(capturedSessionId, 'user', command);
    }

    // Prepare request to local LLM with tools
    const requestBody = {
      model: model,
      messages: messages,
      tools: availableTools,
      tool_choice: 'auto', // Let the model decide when to use tools
      stream: true,
      temperature: 0.7,
      max_tokens: 4096
    };

    const headers = {
      'Content-Type': 'application/json'
    };

    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
    }

    try {
      // Construct the API endpoint URL
      // If baseUrl already includes /chat/completions, use it directly
      // Otherwise, append /chat/completions to the base URL
      let apiUrl = baseUrl;
      if (!baseUrl.includes('/chat/completions')) {
        // Remove trailing slash if present
        apiUrl = baseUrl.replace(/\/$/, '') + '/chat/completions';
      }

      console.log('🔗 Connecting to Local LLM:', apiUrl);

      // Make request to local LLM
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(requestBody),
        timeout: 30000 // 30 second timeout
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Local LLM API error (${response.status}): ${errorText}`);
      }

      // Create session ID for new sessions
      if (!sessionId && !sessionCreatedSent && !capturedSessionId) {
        capturedSessionId = `local_llm_${Date.now()}`;
        sessionCreatedSent = true;

        // Create session in session manager
        sessionManager.createSession(capturedSessionId, cwd || process.cwd());

        // Save the user message now that we have a session ID
        if (command) {
          sessionManager.addMessage(capturedSessionId, 'user', command);
        }

        ws.send(JSON.stringify({
          type: 'session-created',
          sessionId: capturedSessionId
        }));
      }

      // Store request reference for potential abort
      const processKey = capturedSessionId || sessionId || Date.now().toString();
      const abortController = new AbortController();
      activeLocalLLMRequests.set(processKey, abortController);

      // Process streaming response using async iterator
      let buffer = '';
      let toolCalls = []; // Accumulate tool calls from streaming chunks
      let currentToolCall = null;

      try {
        // Read the response body as a stream
        for await (const chunk of response.body) {
          buffer += chunk.toString();
          const lines = buffer.split('\n');
          buffer = lines.pop() || ''; // Keep incomplete line in buffer

          for (const line of lines) {
            const trimmedLine = line.trim();

            // Skip empty lines and [DONE] marker
            if (!trimmedLine || trimmedLine === 'data: [DONE]') continue;

            // Parse SSE data lines
            if (trimmedLine.startsWith('data: ')) {
              try {
                const jsonStr = trimmedLine.slice(6);
                const jsonData = JSON.parse(jsonStr);

                // Extract content and tool calls from delta
                const delta = jsonData.choices?.[0]?.delta;
                const finishReason = jsonData.choices?.[0]?.finish_reason;

                // Handle regular content
                if (delta && delta.content) {
                  let content = delta.content;

                  // Filter out unwanted tokens (Gemini-specific tokens that might appear)
                  content = content.replace(/<end_of_turn>/g, '');
                  content = content.replace(/<start_of_turn>/g, '');

                  // Only send if there's actual content after filtering
                  if (content) {
                    fullResponse += content;

                    // Send incremental response to client
                    ws.send(JSON.stringify({
                      type: 'gemini-response',
                      data: {
                        type: 'message',
                        content: content
                      }
                    }));
                  }
                }

                // Handle tool calls (streaming)
                if (delta && delta.tool_calls) {
                  for (const toolCallDelta of delta.tool_calls) {
                    const index = toolCallDelta.index;

                    // Initialize tool call if new
                    if (!toolCalls[index]) {
                      toolCalls[index] = {
                        id: toolCallDelta.id || `call_${Date.now()}_${index}`,
                        type: 'function',
                        function: {
                          name: '',
                          arguments: ''
                        }
                      };
                    }

                    // Accumulate function name
                    if (toolCallDelta.function?.name) {
                      toolCalls[index].function.name += toolCallDelta.function.name;
                    }

                    // Accumulate function arguments
                    if (toolCallDelta.function?.arguments) {
                      toolCalls[index].function.arguments += toolCallDelta.function.arguments;
                    }
                  }
                }

                // Log finish reason for debugging
                if (finishReason) {
                  console.log('🏁 Stream finished:', finishReason);

                  // If finish reason is tool_calls, we need to execute them
                  if (finishReason === 'tool_calls' && toolCalls.length > 0) {
                    console.log(`🔧 Executing ${toolCalls.length} tool call(s)...`);
                  }
                }
              } catch (parseError) {
                console.error('❌ Error parsing SSE data:', parseError);
                console.error('   Line content:', trimmedLine);
              }
            }
          }
        }

        // Stream completed successfully
        console.log('✅ Local LLM stream completed');

        // Check if we have tool calls to execute
        if (toolCalls.length > 0) {
          console.log('🔧 Processing tool calls:', toolCalls.map(tc => tc.function.name));

          // Execute all tool calls
          const toolResults = [];
          for (const toolCall of toolCalls) {
            try {
              const args = JSON.parse(toolCall.function.arguments);
              const result = await executeTool(
                toolCall.function.name,
                args,
                projectPath || cwd || process.cwd()
              );

              toolResults.push({
                tool_call_id: toolCall.id,
                role: 'tool',
                name: toolCall.function.name,
                content: JSON.stringify(result)
              });

              // Notify client about tool execution
              ws.send(JSON.stringify({
                type: 'gemini-response',
                data: {
                  type: 'message',
                  content: `\n\n🔧 Executed: ${toolCall.function.name}\n${result.success ? '✅ Success' : '❌ Failed'}: ${result.message || result.error || ''}\n`
                }
              }));
            } catch (error) {
              console.error(`❌ Tool execution failed:`, error);
              toolResults.push({
                tool_call_id: toolCall.id,
                role: 'tool',
                name: toolCall.function.name,
                content: JSON.stringify({ success: false, error: error.message })
              });
            }
          }

          // Add assistant's tool call message to history
          if (capturedSessionId) {
            sessionManager.addMessage(capturedSessionId, 'assistant', null, toolCalls);
          }

          // Add tool results to messages
          messages.push({
            role: 'assistant',
            tool_calls: toolCalls
          });

          for (const toolResult of toolResults) {
            messages.push(toolResult);

            // Add to session history
            if (capturedSessionId) {
              sessionManager.addMessage(capturedSessionId, 'tool', toolResult.content);
            }
          }

          // Make another request to get the final response with tool results
          console.log('🔄 Sending tool results back to LLM...');

          const followUpBody = {
            model: model,
            messages: messages,
            tools: availableTools,
            tool_choice: 'auto',
            stream: true,
            temperature: 0.7,
            max_tokens: 4096
          };

          const followUpResponse = await fetch(apiUrl, {
            method: 'POST',
            headers: headers,
            body: JSON.stringify(followUpBody),
            timeout: 30000
          });

          if (!followUpResponse.ok) {
            throw new Error(`Follow-up request failed: ${followUpResponse.status}`);
          }

          // Process follow-up response
          let followUpBuffer = '';
          let followUpContent = '';

          for await (const chunk of followUpResponse.body) {
            followUpBuffer += chunk.toString();
            const lines = followUpBuffer.split('\n');
            followUpBuffer = lines.pop() || '';

            for (const line of lines) {
              const trimmedLine = line.trim();
              if (!trimmedLine || trimmedLine === 'data: [DONE]') continue;

              if (trimmedLine.startsWith('data: ')) {
                try {
                  const jsonData = JSON.parse(trimmedLine.slice(6));
                  const delta = jsonData.choices?.[0]?.delta;

                  if (delta && delta.content) {
                    let content = delta.content
                      .replace(/<end_of_turn>/g, '')
                      .replace(/<start_of_turn>/g, '');

                    if (content) {
                      followUpContent += content;
                      ws.send(JSON.stringify({
                        type: 'gemini-response',
                        data: {
                          type: 'message',
                          content: content
                        }
                      }));
                    }
                  }
                } catch (e) {
                  console.error('Error parsing follow-up:', e);
                }
              }
            }
          }

          // Save follow-up response
          if (capturedSessionId && followUpContent) {
            sessionManager.addMessage(capturedSessionId, 'assistant', followUpContent);
          }
        } else {
          // No tool calls, just save the regular response
          if (capturedSessionId && fullResponse) {
            const cleanResponse = fullResponse
              .replace(/<end_of_turn>/g, '')
              .replace(/<start_of_turn>/g, '');
            sessionManager.addMessage(capturedSessionId, 'assistant', cleanResponse);
          }
        }

        // Clean up request reference
        activeLocalLLMRequests.delete(processKey);

        ws.send(JSON.stringify({
          type: 'gemini-complete',
          exitCode: 0,
          isNewSession: !sessionId && !!command
        }));

        resolve();

      } catch (streamError) {
        console.error('❌ Stream error:', streamError);
        activeLocalLLMRequests.delete(processKey);

        ws.send(JSON.stringify({
          type: 'gemini-error',
          error: `Stream error: ${streamError.message}`
        }));

        reject(streamError);
      }

    } catch (error) {
      console.error('Local LLM error:', error);

      ws.send(JSON.stringify({
        type: 'gemini-error',
        error: `Failed to connect to Local LLM: ${error.message}`
      }));

      reject(error);
    }
  });
}

/**
 * Abort an active Local LLM request
 * @param {string} sessionId - Session ID to abort
 */
function abortLocalLLMSession(sessionId) {
  const abortController = activeLocalLLMRequests.get(sessionId);

  if (abortController) {
    try {
      abortController.abort();
      activeLocalLLMRequests.delete(sessionId);
      return true;
    } catch (error) {
      console.error('Error aborting Local LLM request:', error);
      activeLocalLLMRequests.delete(sessionId);
      return false;
    }
  }

  return false;
}

export {
  queryLocalLLM,
  abortLocalLLMSession
};
