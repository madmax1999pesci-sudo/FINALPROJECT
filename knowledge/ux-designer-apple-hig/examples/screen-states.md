# Worked example: screen states and copy (applies docs/hig-writing.md)

| Screen | State | Copy |
|---|---|---|
| Watchlist | empty | **Add your first stock.** Search by name or symbol, like Apple or AAPL. [Search] |
| Watchlist | loading | (skeleton rows, no text; `aria-busy="true"`) |
| Watchlist | offline | Offline. Showing prices from 10:42 AM. |
| Search | no results | No stocks match "appl3". Check the spelling or try the company name. |
| Stock | unknown symbol | Market Mood can't find "XYZQ". Search for the company instead. [Search] |
| Stock | rate limited | Prices are busy right now. Showing data from 10:42 AM; try again in a minute. [Try Again] |
| Stock | market closed | Market closed. Score as of the last close (Fri 4:00 PM ET). |
| Stock | always | For information only. Not financial advice. |
| Agents | signed out | Agents can change this app, so they're only for the owner. [Sign In] |
| Agents | not admin | This account can't use agents. Ask the app owner for access. |
