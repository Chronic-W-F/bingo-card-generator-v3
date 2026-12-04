export const metadata = {
  applicationName: "Grower Bingo",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Grower Bingo",
  },
  formatDetection: {
    telephone: false,
  },
};

export default function BingoLayout({children}:{children:React.ReactNode}) {
  return children;
}
