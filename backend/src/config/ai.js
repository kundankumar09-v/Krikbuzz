const NVIDIA_CONFIG = {
  baseUrl: process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1',
  apiKey: process.env.NVIDIA_API_KEY || '',
  model: process.env.NVIDIA_MODEL || 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
  temperature: 0.7,
  maxTokens: 2048,
  timeoutSeconds: 30,
};

module.exports = { NVIDIA_CONFIG };
