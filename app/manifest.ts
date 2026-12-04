import type { MetadataRoute } from 'next';

// Lets staff install Greenlight as its own app (Chrome/Edge: "Install Greenlight"; Safari on Mac: File → Add to Dock).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Greenlight · Jellystone Park Zion',
    short_name: 'Greenlight',
    description: 'Marketing approvals and promotion results for Jellystone Park Zion.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#e6e9e1',
    theme_color: '#4a3426',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Queue', url: '/' },
      { name: 'Calendar', url: '/calendar' },
      { name: 'Promotions', url: '/promotions' },
    ],
  };
}
