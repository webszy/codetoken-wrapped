const openingTerms = ['codetoken.cloud', '@WalterAIBuilder']

export const creatorRainTerms = {
  weight: 1.3,
  opening: openingTerms,
  items: [...openingTerms, 'webify.tools', 'deepusername.ai'],
}

// Single glyphs fill the vertical streams. Only the existing word slots use the weights.
export const rainContent = {
  basic: {
    weight: 45,
    characters: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789{}[]()<>/\\;:=+-*_#$@!?%&|^~.',
    items: [
      '=>', '==', '===', '!=', '++', '--', '&&', '||', '??', '?.',
      '</>', '0xFF', '01', '0101', '1010',
    ],
  },
  aiTerms: {
    weight: 15,
    items: [
      'AI', 'AGI', 'LLM', 'ML', 'NLP', 'MCP', 'RAG', 'MoE', 'RLHF', 'API',
      'GPU', 'CUDA', 'JSON', 'Agent', 'Agents', 'Token', 'Tokens', 'Context', 'Prompt',
      'System', 'Assistant', 'Reasoning', 'Thinking', 'Inference', 'Embedding',
      'Transformer', 'Attention', 'Neural', 'Model', 'Training', 'Multimodal',
      'Fine-tuning', 'Function', 'Tool Call', 'Workflow', 'Memory', 'Session', 'Skill',
      'Skills', 'Subagent', 'Harness', 'Vibe Coding', 'AGENTS.md', 'CLAUDE.md',
      'SKILL.md', 'README.md', 'git', 'commit', 'async', 'await', 'return', 'function',
      'import', 'export', 'const', 'class', 'interface',
    ],
  },
  globalModels: {
    weight: 10,
    items: [
      'GPT', 'GPT-3', 'GPT-4', 'GPT-4o', 'GPT-5', 'GPT-5-Codex', 'o1', 'o3',
      'Claude', 'Claude Opus', 'Claude Sonnet', 'Claude Haiku', 'Opus', 'Sonnet',
      'Haiku', 'Gemini', 'Gemini Pro', 'Gemini Flash', 'Grok', 'Grok Code Fast 1',
      'Llama', 'Mistral', 'Mixtral', 'Codestral', 'Gemma', 'Phi',
    ],
  },
  chineseModels: {
    weight: 10,
    groups: [
      {
        weight: 75,
        items: [
          'DeepSeek', 'DeepSeek-R1', 'DeepSeek-V3', 'DeepSeek-V4-Pro', 'DeepSeek-Coder',
          'Qwen', 'Qwen3', 'Qwen3-Coder', 'QwQ', 'Kimi', 'Kimi K2', 'GLM', 'GLM-4.5',
          'GLM-5.1', 'ChatGLM', 'MiniMax', 'MiniMax-M2.5', 'Doubao', 'ERNIE',
          'Hunyuan', 'Yi', 'Baichuan',
        ],
      },
      {
        weight: 25,
        items: ['深度求索', '通义千问', '千问', '月之暗面', '智谱', '豆包', '文心一言', '混元', '百川'],
      },
    ],
  },
  codingTools: {
    weight: 8,
    items: [
      'Codex', 'Codex CLI', 'Claude Code', 'Cursor', 'Antigravity', 'Grok CLI',
      'Windsurf', 'GitHub Copilot', 'Copilot', 'OpenCode', 'Cline', 'Roo Code',
      'Gemini CLI', 'Qwen Code', 'Aider', 'Kiro', 'Trae', 'Replit', 'v0', 'Bolt',
      'Lovable',
    ],
  },
  developer: {
    weight: 5,
    items: [
      'git push', 'git commit', 'git pull', 'git merge', 'git diff', 'npm run build',
      'npm install', 'pnpm dev', 'npm run dev', 'console.log()', 'await agent.run()',
      'tokens++', 'tokens += 1024', 'context.length', 'model.generate()', 'while(true)',
      'return true', 'return null', 'async main()', 'Hello World', '200 OK', '404',
      '500', 'localhost', '127.0.0.1',
      '// TODO', '// FIXME', '// it works!', '// fix later', 'BUG_FIXED', 'ship it',
      'one more prompt', 'just one more fix', 'context full', 'retry(3)', 'rate limited',
      'works on my machine', 'LGTM', '+1024 tokens', '-1 bug',
    ],
  },
  companiesAndFounders: {
    weight: 4,
    groups: [
      {
        id: 'companies',
        weight: 60,
        items: [
          'OpenAI', 'Anthropic', 'Google DeepMind', 'DeepMind', 'xAI', 'Meta AI',
          'Mistral AI', 'DeepSeek', 'Moonshot AI', 'Z.ai', 'MiniMax', 'Alibaba',
          'ByteDance', 'NVIDIA', 'Hugging Face', 'Anysphere',
        ],
      },
      {
        id: 'founders',
        weight: 40,
        items: [
          'Sam Altman', 'Elon Musk', 'Ilya Sutskever', 'Greg Brockman', 'Dario Amodei',
          'Daniela Amodei', 'Demis Hassabis', 'Jensen Huang', 'Arthur Mensch',
          '梁文锋', '杨植麟', '唐杰',
        ],
      },
    ],
  },
  wrappedAndHistory: {
    weight: 3,
    items: [
      'CodeToken Wrapped', 'Wrapped', '2026', '2027', '365 days', 'Your Year', 'AI Coding',
      'Year in Code', '2026 Wrapped', 'Total Tokens', 'Active Days', 'Coding Hours',
      'Top Model', '1M Tokens', '1B Tokens', '+1000 XP', '2026 → 2027',
      '2017 Attention', '2020 GPT-3', '2022 ChatGPT', '2023 GPT-4', '2024 Claude 3',
      '2025 DeepSeek-R1', '2025 Vibe Coding', '2026 CodeToken Wrapped',
    ],
  },
}

export const agentRainMultipliers = {
  core: 5,
  models: 4,
  founders: 3,
  technologies: 2,
  easterEggs: 2,
  default: 1,
}

// Only terms absent from the default catalog use these destination pools.
export const newRainTermPools = {
  core: 'companies',
  models: 'globalModels',
  founders: 'founders',
  technologies: 'aiTerms',
  easterEggs: 'developer',
}

export const agentRainProfiles = {
  codex: {
    core: ['Codex', 'Codex CLI', 'OpenAI', 'GPT', 'GPT-5', 'GPT-5-Codex'],
    models: ['GPT-3', 'GPT-4', 'GPT-4o', 'o1', 'o3'],
    founders: ['Sam Altman', 'Ilya Sutskever', 'Greg Brockman'],
    technologies: ['AGENTS.md', 'tools', 'reasoning', 'sandbox', 'apply_patch', 'codex exec'],
    easterEggs: ['2020 GPT-3', '2022 ChatGPT', '2023 GPT-4'],
  },
  claude: {
    core: ['Claude', 'Claude Code', 'Anthropic'],
    models: ['Claude Opus', 'Claude Sonnet', 'Claude Haiku', 'Opus', 'Sonnet', 'Haiku'],
    founders: ['Dario Amodei', 'Daniela Amodei'],
    technologies: ['CLAUDE.md', 'SKILL.md', 'MCP', 'Skills', 'Subagent', 'Thinking', 'context', 'claude'],
    easterEggs: ['2024 Claude 3', 'context full', 'one more prompt'],
  },
  antigravity: {
    core: ['Antigravity', 'Google', 'Google DeepMind', 'DeepMind', 'Gemini'],
    models: ['Gemini Pro', 'Gemini Flash', 'Gemma'],
    founders: ['Demis Hassabis', 'Larry Page', 'Sergey Brin'],
    technologies: ['Gemini CLI', 'GEMINI.md', 'Multimodal', 'Transformer', 'Attention', 'Google AI', 'Agent', 'Workflow'],
    easterEggs: ['2017 Attention'],
  },
  grok: {
    core: ['Grok', 'Grok CLI', 'xAI', 'Grok Code Fast 1'],
    models: ['Grok-3', 'Grok-4', 'Grok Code'],
    founders: ['Elon Musk'],
    technologies: ['Reasoning', 'Thinking', 'Inference', 'Context', 'Agent', 'Tool Call', 'GROK.md'],
    easterEggs: ['Hello Mars', '42', "Don't Panic", 'To Mars'],
  },
}

export type RainAgent = 'all' | keyof typeof agentRainProfiles
export const rainAgents: RainAgent[] = ['all', ...Object.keys(agentRainProfiles) as (keyof typeof agentRainProfiles)[]]
