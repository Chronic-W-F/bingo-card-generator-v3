import RegisterWorker from "./RegisterWorker";
import { FAN_TITLE, FAN_DISCLAIMER } from "@/lib/fanEdition";
import "./theme.css";

export const metadata = {
  title: FAN_TITLE,
  description: "An unofficial Bingo game for the breeder-history and grower community.",
  icons: {icon:"/icons/icon-192.png",apple:"/icons/icon-192.png"},
};

export default function RootLayout({children}:{children:React.ReactNode}) {
  return (
    <html lang="en">
      <body>
        <RegisterWorker />
        <header className="edition-header">
          <div className="edition-wrap">
            <a className="edition-brand" href="/?nosplash=1" aria-label="Syndicate Nights Bingo home">
              <span className="edition-kicker">THE SEED ARCHIVES / FAN EDITION</span>
              <span className="edition-name">Syndicate Nights <em>Bingo</em></span>
            </a>
            <div className="edition-badge">01<br/>FREE PLAY</div>
          </div>
        </header>
        {children}
        <footer className="edition-footer">{FAN_DISCLAIMER}</footer>
      </body>
    </html>
  );
}
