/** @type {import('jest').Config} */
const config = {
  testEnvironment: 'node',
  // Transform ESM imports via Babel (works without "type":"module")
  transform: {
    '^.+\\.js$': ['babel-jest', {
      presets: [
        ['@babel/preset-env', { targets: { node: 'current' }, modules: 'commonjs' }],
      ],
    }],
  },
  moduleNameMapper: {
    // Resolve Next.js path alias @/ -> root
    '^@/(.*)$': '<rootDir>/$1',
  },
  testMatch: ['**/tests/**/*.test.js'],
  collectCoverageFrom: ['lib/**/*.js'],
  coverageDirectory: 'coverage',
  verbose: true,
}

module.exports = config
