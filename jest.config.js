/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ["<rootDir>/test", "./src"],
  testMatch: ["**/*.test.ts", "**/__tests__/*.ts"],
  transform: {
    "^.+\\.tsx?$": ["ts-jest", {
      useESM: true
    }]
  },
  modulePathIgnorePatterns: ["^.+\\.d.ts?$"]
};
