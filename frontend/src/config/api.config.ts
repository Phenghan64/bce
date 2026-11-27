/**
 * API 配置
 * 在 Web 开发中使用相对路径走代理
 * 生产环境根据部署路径自动调整
 */

// 该静态展示版不连接后端；保留 API 配置供完整产品版本使用。
export const DEMO_MODE = true;

// 检测是否在 /doho/ 路径下部署（生产环境）
const isProd = typeof window !== 'undefined' && window.location.pathname.includes('/doho/');

export const SERVER_CONFIG = {
  // 主后端服务器 (统一使用 8001 端口)
  MAIN: {
    HTTP: 'http://111.229.184.251:8001'
  }
};

// API 基础 URL
// - Web 生产环境 (doho): 使用 /doho 路径（完整版本可由 Nginx 代理到后端）
// - Web 开发环境: 使用相对路径走 Vite 代理
export const API_BASE_URL = isProd ? '/doho' : '';

// 聊天 API 基础 URL（与 API_BASE_URL 保持一致）
export const CHAT_API_BASE_URL = API_BASE_URL;

/**
 * 构建完整的 API URL
 * @param path - API 路径，如 '/api/chat/completions'
 * @param base - 可选，自定义 base URL
 * @returns 完整的 URL
 */
export function getApiUrl(path: string, base = API_BASE_URL) {
  // 如果 path 已经是完整 URL，直接返回
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  // 确保 path 以 / 开头
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}
