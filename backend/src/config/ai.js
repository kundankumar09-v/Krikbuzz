const NVIDIA_CONFIG = {
  baseUrl: process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1',
  apiKey: process.env.NVIDIA_API_KEY || '',
  model: process.env.NVIDIA_MODEL || 'meta/llama-3.1-70b-instruct',
  temperature: 0.7,
  maxTokens: 512,
  timeoutSeconds: 30,
};

module.exports = { NVIDIA_CONFIG };