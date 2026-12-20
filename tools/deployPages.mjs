// Publishes dist-public to the gh-pages branch (calmbgm.com).
//
// Replaces the gh-pages package, which lists every file of the old site on one `git rm` command line and
// fails on Windows ("spawn ENAMETOOLONG") once the site has a few thousand files. Here the old site is
// removed with `git rm -r .`, so no command line grows with the site.
//
//   node tools/deployPages.mjs            build a commit on top of origin/gh-pages and push it
//   node tools/deployPages.mjs --dry-run  build the commit and report it, push nothing
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const SRC = path.join(ROOT, 'dist-public');
const BRANCH = 'gh-pages';
const dryRun = process.argv.includes('--dry-run');

// text files are stored with LF, as the gh-pages package did (files copied from a Windows checkout of public/
// carry CRLF); binary files are left alone by git's text detection
const git = (args, cwd = ROOT) => execFileSync('git', ['-c', 'core.autocrlf=true', '-c', 'core.safecrlf=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();

if (!fs.existsSync(path.join(SRC, 'index.html'))) {
    console.error('dist-public/index.html is missing: run npm run build:public first.');
    process.exit(1);
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'calmbgm-pages-'));
let added = false;
try {
    git(['fetch', '-q', 'origin', BRANCH]);
    git(['worktree', 'add', '-q', '--detach', work, `origin/${BRANCH}`]);
    added = true;
    git(['rm', '-r', '-q', '-f', '--ignore-unmatch', '.'], work);
    fs.cpSync(SRC, work, { recursive: true, filter: (src) => path.basename(src) !== '.git' });
    git(['add', '-A'], work);
    const changes = git(['diff', '--cached', '--shortstat'], work);
    if (!changes) {
        console.log(`Nothing to publish: ${BRANCH} already matches dist-public.`);
    } else {
        git(['commit', '-q', '-m', 'Updates'], work);
        const commit = git(['log', '-1', '--format=%h'], work);
        if (dryRun) console.log(`Dry run: commit ${commit} built (${changes.trim()}), not pushed.\n${git(['diff', '--stat=100', 'HEAD~1', 'HEAD'], work).split('\n').slice(-12).join('\n')}`);
        else {
            git(['push', '-q', 'origin', `HEAD:${BRANCH}`], work);
            console.log(`Published ${commit} to ${BRANCH} (${changes.trim()}).`);
        }
    }
} finally {
    if (added) git(['worktree', 'remove', '--force', work]);
    else fs.rmSync(work, { recursive: true, force: true });
}
