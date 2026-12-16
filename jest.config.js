// Date-model assertions use the server's UTC test baseline on every developer host.
process.env.TZ = 'UTC';

module.exports = {
  roots: ['<rootDir>/src/test/unit'],
  testRegex: '(/src/test/.*|\\.(test|spec))\\.(ts|js)$',
  testEnvironment: 'node',
  transform: {
    // The real functional claim orchestrator imports Chai dynamically.
    '^.+/src/test/functionalTests/specClaimHelpers/api/steps\\.js$': 'babel-jest',
    '^.+/src/main/assets/js/.+\\.js$': 'babel-jest',
    '^.+\\.ts?$': ['ts-jest', {"isolatedModules": true}],
    // Client assets use ESM exports; transform so Jest can require them in unit tests
    '^.+/src/main/assets/js/.+\\.js$': 'babel-jest',
    // ESM-only deps: transform so Jest can load them
    '.*/node_modules/(nock|@mswjs/interceptors|rettime|@open-draft|strict-event-emitter|outvariant|is-node-process|headers-polyfill|@mswjs|@dr\.pogodin/csurf|cookie|@exodus/bytes|entities|html-encoding-sniffer|@asamuzakjp/css-color|@asamuzakjp/generational-cache|cssstyle|@csstools|parse5|parse5-parser-stream|jsdom|@tootallnate/once|uuid|chai|@asamuzakjp/dom-selector|config|bcp-47|bcp-47-match|is-alphabetical|is-alphanumerical|is-decimal)/.+\\.(js|mjs|cjs)$': 'babel-jest',
  },
  transformIgnorePatterns: [
    '/node_modules/(?!(nock|@mswjs/interceptors|rettime|@open-draft|strict-event-emitter|outvariant|is-node-process|headers-polyfill|@mswjs|@dr\\.pogodin/csurf|cookie|@exodus/bytes|entities|html-encoding-sniffer|@asamuzakjp/css-color|@asamuzakjp/generational-cache|cssstyle|@csstools|parse5|parse5-parser-stream|jsdom|@tootallnate/once|uuid|chai|@asamuzakjp/dom-selector|config|bcp-47|bcp-47-match|is-alphabetical|is-alphanumerical|is-decimal)/)(?!.*?/node_modules/)',
  ],
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'node'],
  moduleNameMapper: {
    '^nock$': '<rootDir>/__mocks__/nockCjs.js',
    '^otplib$': '<rootDir>/__mocks__/otplib.js',
    '^common/(.*)$': '<rootDir>/src/main/common/$1',
    '^models/(.*)$': '<rootDir>/src/main/common/models/$1',
    '^form/(.*)$': '<rootDir>/src/main/common/form/$1',
    '^modules/(.*)$': '<rootDir>/src/main/modules/$1',
    '^client/(.*)$': '<rootDir>/src/main/app/client/$1',
    '^routes/(.*)$': '<rootDir>/src/main/routes/$1',
    '^services/(.*)$': '<rootDir>/src/main/services/$1',
    '^app/auth/(.*)$': '<rootDir>/src/main/app/auth/$1'
  },
  setupFilesAfterEnv: ['./jest.setup.redis-mock.js', './jest.setup.js'],
  reporters: [
    'default',
    // Published to the Jenkins Test Result page (master) and as an Actions artifact (PRs)
    ['jest-junit', {
      outputDirectory: './test-output/unit',
      outputName: 'unit-test-results.xml',
      classNameTemplate: '{classname}',
      titleTemplate: '{title}',
      ancestorSeparator: ' > ',
      addFileAttribute: 'true',
    }],
  ],
};
