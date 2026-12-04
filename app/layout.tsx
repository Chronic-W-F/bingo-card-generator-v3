import RegisterWorker from "./RegisterWorker";

export const metadata = {
  title: "Grower Bingo Generator",
  description: "Generate randomized grow bingo cards with sponsor branding"
};

export default function RootLayout({
  children
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif" }}>
        <style>{'*,*::before,*::after{box-sizing:border-box}button{max-width:100%}input,textarea{max-width:100%}button:disabled{cursor:not-allowed;opacity:.65}'}</style>
        <RegisterWorker />
        {children}
      </body>
    </html>
  );
}
