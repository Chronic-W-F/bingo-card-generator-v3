export const metadata = {
  applicationName: "Syndicate Nights Bingo",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Syndicate Nights Bingo",
  },
  formatDetection: {
    telephone: false,
  },
};

export default function BingoLayout({children}:{children:React.ReactNode}) {
  return children;
}
