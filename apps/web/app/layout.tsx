import type { Metadata } from "next";
import localFont from "next/font/local";
import Link from "next/link";
import "./globals.css";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
});

export const metadata: Metadata = {
  title: "Squad",
  description: "Recruiter role discovery",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={geistSans.variable}>
        <nav className="nav">
          <Link href="/roles" className="nav-logo">
            Squad
          </Link>
          <div className="nav-links">
            <Link href="/roles" className="nav-link">
              Roles
            </Link>
            <Link href="/preferences" className="nav-link">
              Preferences
            </Link>
            <Link href="/matches" className="nav-link">
              Matches
            </Link>
          </div>
        </nav>
        {children}
      </body>
    </html>
  );
}
