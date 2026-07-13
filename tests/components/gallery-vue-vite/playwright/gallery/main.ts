// Playwright component gallery. Renders one story per ?story=<id> URL,
// or an index of all stories when no story is specified.
//
// This file lives at playwright/gallery/main.ts. Stories are discovered
// relative to it — adjust the glob and baseId() if your components do not
// live under src/.
import { createApp, defineComponent, h, onMounted, type Component } from 'vue';

const storyFiles = import.meta.glob('../../src/**/*.story.{ts,js,vue}');

// '../../src/components/Button.story.ts' -> 'components/Button'
function baseId(file: string): string {
  return file.replace(/^(\.\.\/)+src\//, '').replace(/\.story\.\w+$/, '');
}

const rootElement = document.getElementById('story-root')!;

function signalLoaded() {
  rootElement.setAttribute('data-story-loaded', 'true');
}

function signalError(error: unknown) {
  const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
  const pre = document.createElement('pre');
  pre.textContent = message;
  rootElement.appendChild(pre);
  rootElement.setAttribute('data-story-error', 'true');
}

window.addEventListener('error', event => signalError(event.error ?? event.message));
window.addEventListener('unhandledrejection', event => signalError(event.reason));

async function allStoryIds(): Promise<string[]> {
  const ids: string[] = [];
  for (const [file, load] of Object.entries(storyFiles)) {
    const module = await load() as Record<string, unknown>;
    for (const exportName of Object.keys(module))
      ids.push(`${baseId(file)}/${exportName}`);
  }
  return ids.sort();
}

// Story id is '<path under src, without .story.*>/<ExportName>', for example
// 'components/Button/Primary'. A unique suffix like 'Button/Primary' works
// too. A .story.vue file is a single story, addressable by its path alone.
async function resolveStory(storyId: string): Promise<Component> {
  const files = Object.keys(storyFiles);
  const tryResolve = async (basePart: string, exportName: string): Promise<Component | undefined> => {
    let matches = files.filter(file => baseId(file) === basePart);
    if (!matches.length)
      matches = files.filter(file => baseId(file).endsWith('/' + basePart));
    if (matches.length !== 1)
      return undefined;
    const module = await storyFiles[matches[0]]() as Record<string, any>;
    return module[exportName];
  };
  const separator = storyId.lastIndexOf('/');
  const story = (separator !== -1 && await tryResolve(storyId.slice(0, separator), storyId.slice(separator + 1)))
      || await tryResolve(storyId, 'default');
  if (!story)
    throw new Error(`Story "${storyId}" not found. Known stories:\n${(await allStoryIds()).join('\n')}`);
  return story;
}

async function renderIndex() {
  const heading = document.createElement('h1');
  heading.textContent = 'Stories';
  const list = document.createElement('ul');
  for (const id of await allStoryIds()) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = '?story=' + encodeURIComponent(id);
    link.textContent = id;
    item.appendChild(link);
    list.appendChild(item);
  }
  rootElement.append(heading, list);
  signalLoaded();
}

async function main() {
  const params = new URLSearchParams(location.search);
  const storyId = params.get('story');
  if (!storyId)
    return renderIndex();
  const argsParam = params.get('args');
  const args = argsParam === null ? undefined : JSON.parse(argsParam);
  const story = await resolveStory(storyId);
  const host = defineComponent(() => {
    // Signal readiness after the story has mounted.
    onMounted(() => signalLoaded());
    return () => h(story, args !== undefined ? { args } : {});
  });
  const app = createApp(host);
  app.config.errorHandler = error => signalError(error);
  app.mount(rootElement);
}

main().catch(signalError);
