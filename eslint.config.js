import {defineConfig} from 'eslint/config';
import gnome from 'eslint-config-gnome';

export default defineConfig([
    gnome.configs.recommended,
    gnome.configs.jsdoc,
    {
        ignores: ['eslint.config.js', 'node_modules'],
    }, {
        languageOptions: {
            globals: {
                global: 'readonly',
            },
        },
    },
]);
