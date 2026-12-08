module.exports = {
  plugins: {
    '@release-it/conventional-changelog': {
      preset: {
        name: 'conventionalcommits',
        types: [
          { type: 'feat', section: '🚀 Features' },
          { type: 'fix', section: '🐛 Bug Fixes' },
          { type: 'ui', section: '🎨 UI' },
          { type: 'infra', section: '⚙️ Infrastructure' },
          { type: 'refactor', section: '♻️ Refactor' },
          { type: 'perf', section: '⚡ Performance' },
          { type: 'chore', section: '🔧 Chores' },
          { type: 'docs', section: '📚 Docs' },
          { type: 'test', section: '🧪 Tests' },
        ],
      },
      parserOpts: {
        headerPattern: /^\[(@\w+)\]:\s(\w+):\s(.*)$/,
        headerCorrespondence: ['author', 'type', 'subject'],
      },
      infile: 'CHANGELOG.md',
    },
  },
  npm: { publish: false }, // bump package.json version only
  git: {
    tagName: 'v${version}',
    commitMessage: '[@santihs]: chore: release v${version}',
  },
  github: {
    release: true, // GitHub Release per tag; token from GITHUB_TOKEN (gh auth token)
  },
};
