## AWS Quiz App — Web

Stack: Vite + React 19, Tailwind CSS v4, Flowbite & Flowbite-React.

### Scripts

- Dev server
	- `npm run dev`
- Production build
	- `npm run build`
- Preview build
	- `npm run preview`

### Tailwind setup

- CSS entry at `src/index.css` imports Tailwind v4 via `@import "tailwindcss";`.
- Tailwind config: `tailwind.config.js` with Flowbite plugin and content paths.
- PostCSS: `postcss.config.js` uses `@tailwindcss/postcss` with autoprefixer.

### Flowbite

- Packages: `flowbite` and `flowbite-react`.
- Tailwind content includes `./node_modules/flowbite/**/*.js` and `./node_modules/flowbite-react/**/*.{js,jsx,ts,tsx}`.
- Example usage added in `src/App.jsx`.

### Notes

- If you add custom CSS with Tailwind directives or apply, keep it in `src/index.css` or enable the reference directive if using CSS Modules.
- To add more Flowbite components, see https://flowbite-react.com/docs/components/button.
