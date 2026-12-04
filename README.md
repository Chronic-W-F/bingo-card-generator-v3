# Syndicate Nights Bingo

An independent fan-edition mirror of Harvest Heroes Bingo V3. It keeps the host generator, caller, progress backup, player cards, winners, and PDF downloads while changing the visual identity and word presets. This is free play only.

- **Syndicate mix** includes public podcast and Discord references, seed-history terms, and familiar grow-room squares.
- **Classic grower terms** restores the original word pool for a more general round.
- The navy, dusty blue, and bone artwork is original. The blue accent was inspired by publicly displayed [Breeders Syndicate merch](https://breeders-syndicate-shop.fourthwall.com/collections/all); community references came from [Matthew Riot’s public links](https://link.me/breederssyndicate) and the [Cannaluminati collection](https://breeders-syndicate-shop.fourthwall.com/en-us/collections/cannaluminati).
- The fan edition is not affiliated with or endorsed by Breeders Syndicate, Matthew Riot, or Riot Seed Co. It includes no official logos, payment collection, or prize transactions.

The branch uses the existing application stack and Firebase configuration but stores its own packs in the `syndicateFanBingoPacks` collection. Its links use the `pack_syn_` prefix and it has a separate browser-storage namespace. Deploy it as a preview, not over Harvest Heroes production. To run standalone, supply a Firebase service account through the hosting platform's environment settings. Use the Firebase emulator with project ID `demo-bingo` for local testing.

`npm ci`, then `npm test` and `npm run build`. Start with `npm start`.
