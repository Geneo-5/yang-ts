import type { AppProps } from "next/app";
import FileProtocolBanner from "../app/file-protocol-banner";
import "../app/styles.css";

export default function App({ Component, pageProps }: AppProps) {
  return (
    <>
      <FileProtocolBanner />
      <Component {...pageProps} />
    </>
  );
}
