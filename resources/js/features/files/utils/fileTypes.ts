export type FileKind =
  'code' | 'data' | 'text' | 'image' | 'archive' | 'pdf' | 'video' | 'audio' | 'other';

export interface FileType {
  kind: FileKind;
  label: string;
  language: string;
  mime?: string;
  extractable?: boolean;
}

const PLAIN: FileType = { kind: 'other', label: 'Plain Text', language: 'plaintext' };

const TYPES = new Map<string, FileType>();
const define = (
  extensions: string,
  kind: FileKind,
  label: string,
  language = 'plaintext',
  more: Partial<FileType> = {}
) =>
  extensions
    .split(' ')
    .forEach((extension) => TYPES.set(extension, { kind, label, language, ...more }));

define('js mjs cjs', 'code', 'JavaScript', 'javascript');
define('jsx', 'code', 'JavaScript React', 'javascript');
define('ts', 'code', 'TypeScript', 'typescript');
define('tsx', 'code', 'TypeScript React', 'typescript');
define('html htm', 'code', 'HTML', 'html');
define('css', 'code', 'CSS', 'css');
define('scss sass', 'code', 'SCSS', 'scss');
define('less', 'code', 'LESS', 'less');
define('vue', 'code', 'Vue');
define('svelte', 'code', 'Svelte');
define('graphql', 'code', 'GraphQL', 'graphql');
define('py', 'code', 'Python', 'python');
define('go', 'code', 'Go', 'go');
define('rs', 'code', 'Rust', 'rust');
define('java', 'code', 'Java', 'java');
define('c', 'code', 'C', 'c');
define('h', 'code', 'C Header', 'c');
define('cpp', 'code', 'C++', 'cpp');
define('hpp', 'code', 'C++ Header', 'cpp');
define('cs', 'code', 'C#', 'csharp');
define('php', 'code', 'PHP', 'php');
define('rb', 'code', 'Ruby', 'ruby');
define('sh', 'code', 'Shell', 'shell');
define('bash', 'code', 'Bash', 'shell');
define('zsh', 'code', 'Zsh', 'shell');
define('sql', 'code', 'SQL', 'sql');
define('dockerfile', 'code', 'Dockerfile', 'dockerfile');
define('makefile', 'code', 'Makefile');

define('json', 'data', 'JSON', 'json');
define('yaml yml', 'data', 'YAML', 'yaml');
define('xml', 'data', 'XML', 'xml');
define('toml', 'data', 'TOML');
define('ini', 'data', 'INI', 'ini');
define('conf config', 'data', 'Config');
define('env', 'data', 'Environment', 'shell');

define('md markdown', 'text', 'Markdown', 'markdown');
define('txt log', 'text', 'Plain Text');
define('csv tsv', 'text', 'Table');
define('gitignore', 'text', 'Git Ignore');
define('dockerignore', 'text', 'Docker Ignore');

define('jpg jpeg', 'image', 'Image', 'plaintext', { mime: 'image/jpeg' });
define('png', 'image', 'Image', 'plaintext', { mime: 'image/png' });
define('gif', 'image', 'Image', 'plaintext', { mime: 'image/gif' });
define('webp', 'image', 'Image', 'plaintext', { mime: 'image/webp' });
define('bmp', 'image', 'Image', 'plaintext', { mime: 'image/bmp' });
define('ico', 'image', 'Image', 'plaintext', { mime: 'image/x-icon' });
define('svg', 'image', 'SVG', 'xml', { mime: 'image/svg+xml' });

define('zip tar tar.gz tgz', 'archive', 'Archive', 'plaintext', { extractable: true });
define('gz rar 7z bz2 xz', 'archive', 'Archive');
define('pdf', 'pdf', 'PDF');
define('mp4 avi mov wmv flv webm mkv', 'video', 'Video');
define('mp3 wav flac aac ogg m4a', 'audio', 'Audio');

export function fileType(path: string): FileType {
  const name = (path.split('/').pop() ?? path).toLowerCase();
  const [first, ...extensions] = name.split('.');
  if (first === 'dockerfile' || first === 'makefile') return TYPES.get(first) ?? PLAIN;
  if (name.startsWith('.env.')) return TYPES.get('env') ?? PLAIN;
  for (let index = Math.max(extensions.length - 2, 0); index < extensions.length; index++) {
    const type = TYPES.get(extensions.slice(index).join('.'));
    if (type) return type;
  }
  return PLAIN;
}
