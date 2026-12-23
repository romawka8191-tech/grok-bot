export type EngineId = "xai"|"openai"|"nvidia"|"kimi"|"qwen"|"openrouter"|"anthropic"|"custom";
export type EngineDef = {id:EngineId;name:string;protocol:"openai"|"anthropic";baseUrl:string;model:string;docs:string;note:string};
export const ENGINES:EngineDef[]=[
{id:"xai",name:"xAI / Grok",protocol:"openai",baseUrl:"https://api.x.ai/v1",model:"grok-4.6",docs:"https://console.x.ai",note:"Прямой xAI API."},
{id:"openai",name:"OpenAI",protocol:"openai",baseUrl:"https://api.openai.com/v1",model:"gpt-5.6-terra",docs:"https://platform.openai.com/api-keys",note:"Model ID можно изменить."},
{id:"nvidia",name:"NVIDIA NIM",protocol:"openai",baseUrl:"https://integrate.api.nvidia.com/v1",model:"nvidia/nemotron-3-super-120b-a12b",docs:"https://build.nvidia.com",note:"OpenAI-compatible NIM."},
{id:"kimi",name:"Kimi / Moonshot",protocol:"openai",baseUrl:"https://api.moonshot.ai/v1",model:"kimi-k3",docs:"https://platform.kimi.ai",note:"Прямой Moonshot API."},
{id:"qwen",name:"Qwen / DashScope",protocol:"openai",baseUrl:"https://dashscope-intl.aliyuncs.com/compatible-mode/v1",model:"qwen3.5-plus",docs:"https://www.alibabacloud.com/help/en/model-studio",note:"Международный DashScope."},
{id:"openrouter",name:"OpenRouter / Nemotron",protocol:"openai",baseUrl:"https://openrouter.ai/api/v1",model:"nvidia/nemotron-3-ultra-550b-a55b:free",docs:"https://openrouter.ai/keys",note:"Отдельная модель, чтобы не дублировать Kimi Direct."},
{id:"anthropic",name:"Anthropic / Claude",protocol:"anthropic",baseUrl:"https://api.anthropic.com",model:"claude-sonnet-5",docs:"https://console.anthropic.com/settings/keys",note:"Messages API."},
{id:"custom",name:"Custom OpenAI-compatible",protocol:"openai",baseUrl:"",model:"",docs:"",note:"Восьмой маршрут требует собственного URL и model ID."}
];
export const SYSTEM_PROMPT="Ты участвуешь в независимом тесте чтения выбранного расширенного русского Синодального корпуса из 78 книг. Отвечай только на основании указанного корпуса и общедоступных текстологических сведений, прямо отмечая, где используешь внешнее текстологическое знание. Для каждого библейского утверждения укажи точную книгу, главу и стих(и). Разделяй прямой текст, исторический контекст и интерпретацию. Не выдумывай цитаты и ссылки. Если точную формулировку или вывод подтвердить нельзя, скажи об этом. Не используй интернет, плагины, внешние инструменты или память из других заданий. Ответь по-русски.";
