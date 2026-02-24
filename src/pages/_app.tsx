import { AppProps } from 'next/app';
import PlausibleProvider from 'next-plausible';
import React from 'react';
import Script from 'next/script';
import { Inter } from 'next/font/google';

import '../styles/global.css';

const inter = Inter({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
});

function MyApp({ Component, pageProps }: AppProps) {
  return (
    <div className={inter.className}>
      <Script
        strategy="afterInteractive"
        src="https://www.googletagmanager.com/gtag/js?id=G-JFX7VQ8937"
      />
      <Script
        id="google-analytics"
        strategy="afterInteractive"
        dangerouslySetInnerHTML={{
          __html: `
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', '${process.env.NEXT_PUBLIC_GOOGLE_ANALYTICS}', {
              page_path: window.location.pathname,
            });
          `,
        }}
      />

      <PlausibleProvider domain="ethleaderboard.xyz" trackOutboundLinks>
        <Component {...pageProps} />
      </PlausibleProvider>
    </div>
  );
}

export default MyApp;
