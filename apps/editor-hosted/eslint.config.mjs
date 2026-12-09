import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'manuscript_projects/**/*', '.manuscript-templates/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
