declare module 'ssh2';
declare module 'ssh-config';
declare module 'turndown';

declare module '@anthropic-ai/claude-agent-sdk' {
  export type HookEvent = any;
  export type HookCallback = (...args: any[]) => any;
  export type HookCallbackMatcher = any;
  export type PreToolUseHookInput = any;
  export type HookInput = any;
  export type HookJSONOutput = any;
  export type PostToolUseHookInput = any;
}
