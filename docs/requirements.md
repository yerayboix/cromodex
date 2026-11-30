# Requirements — cromodex

An **anonymous** sticker-trading board for a closed group of users. It is not a collection manager: each user lists the cards they want to trade and offers are negotiated blindly until a deal is accepted.

## 1. Users and access

- Closed group of **6 users**, with login. No public sign-up.
- All activity (listings, offers, wanted cards) is **anonymous** to the other users.
- Identity is revealed only in **accepted trades**.
- The administrator (database owner) can see everything; the group trusts them. Anonymity is not required at a technical level against the admin.

## 2. Collections

- Everything belongs to a **collection**. For now there is only *One Piece — Rumbo a Egghead* (Panini): stickers `1`–`177` and `F1`–`F27`.
- The model must allow adding collections in the future without structural changes.
- The list of valid codes for each collection is **defined in the app's code** (it is official and fixed); typed codes are validated against it.
- Each collection also says which cards are of each **kind**, and the app draws them apart everywhere (board, album, trades):
  - **Special** (`F1`–`F27` here) and **chrome** (*cromadas*, "Brilli Brilli" here) cards each get one of two **looks**, chosen per collection:
    - *Gold*: a burnished gold frame that turns, with a light running round it, and a special face. Three faces exist: *sun* (gold foil with rays, the default), *holo* (rainbow foil) and *night* (night blue, stars, gold lettering).
    - *Silver*: an iridescent silver frame (soft rainbow bands that turn slowly) and a glint that crosses the face.
  - By default specials are gold and chrome cards silver. In *Rumbo a Egghead* it is the other way round: the cromadas are gold and the F specials silver.
  - **Piece of a set** (*conjunto*): cards that together form one picture. Each shows its slice of a shared picture and "Pieza 2/4". The album draws each set as one block in its real shape with what is missing.
  - A card can be chrome and a piece of a set at once. The board can be filtered by chrome cards and by set pieces.

## 3. Listings (board)

- A user lists a **card code**, saying how many copies they have.
- **Each copy is an independent listing** with its own lifecycle: listing 3 copies creates 3 listings that are negotiated, accepted or withdrawn separately.
- The board shows every active listing in the collection, **with no visible author**.
- When a deal is accepted on a listing, the listing **disappears** from the board.
- The author can **withdraw** their listing at any time; open negotiations on it are cancelled.

## 4. Negotiations

- Any user (except the author) can open a **negotiation** on a listing by offering one or more card codes: *"I'll give you 45 and F12 for your 88"*.
- The author always gives **one copy of the listed card**; that side never changes.
- A negotiation proceeds in **turns**: each turn is a proposal with the list of codes the offerer gives.
  - The author can **counter-offer** asking for another combination of codes: *"OK, but add 15"*.
  - The offerer can reply with another proposal.
  - Whoever receives the latest proposal can **accept** it, **counter** it, or **reject** the whole negotiation.
- **Codes only**: no chat, no free text.
- There is **no check** that the offerer owns the cards they offer.
- An offer **may repeat codes** (e.g. *45 + 45*); it is up to the receiver.
- There can be **several open negotiations** on the same listing.
- **All negotiations are visible to everyone** (so offers can be improved), but they are **untraceable**:
  - Each negotiation has its **own alias** (e.g. *Oferta A*, *Oferta B*), unique within its listing.
  - It is impossible to tell whether two negotiations belong to the same person.
- Until a deal is accepted, either party can **withdraw** (cancel the negotiation).
- **Rejected or cancelled** negotiations disappear: they are not kept in the log.

## 5. Accepting a deal

- **Trade window (optional, per collection):** a collection may only allow accepting at certain times of the week, set in code (`tradeWindow` in `src/lib/collections.ts`, weekly slots in a time zone). Publishing, offering, countering, rejecting and withdrawing stay open all the time; only accepting waits. *Rumbo a Egghead* opens from Saturday 00:00 to Sunday 23:59, Madrid time. The board and *Mis tratos* say whether the window is open and when it opens or closes; outside it, *Aceptar* is disabled with the reason, and the server refuses it anyway. When a window opens, members with offers waiting for their answer get a Telegram notice.

- Before accepting, an **explicit warning** is shown (UI copy, in Spanish):
  > **ESTA ACCIÓN NO SE PUEDE DESHACER.** Al aceptar se revelará públicamente quiénes participan en el intercambio.
  >
  > *(This action cannot be undone. Accepting will publicly reveal who takes part in the trade.)*
- On accept:
  1. The trade is **closed and final**.
  2. The listing becomes **traded** and disappears from the board; its other open negotiations are cancelled.
  3. **What you can no longer give is freed**, for both members of the deal. With an album: per card given, you can still give your copies − 1 (the pasted one) − the copies committed in trades not handed over yet; your listings of that card and your offers giving it beyond that are freed (listings with no offers first, then your newest offers, then listings with offers). Without an album (copies unknown): only the offerer's other offers giving any of the same codes are cancelled, and listings stay. The accept dialog lists what will be freed on your side; the owner of a listing freed by someone else's accept is notified.
  4. The trade is logged with the names of both participants.

## 6. Trade log

- Public to all users.
- Shows only **accepted** trades, **with names**: *"Pepe ⇄ Laura — 88 for 45 + 15"*, with date.
- Ongoing negotiations do not appear in the log (they are visible, anonymously, on the board).
- *Mis tratos* lists your own closed trades, the ones still to hand over first. Either of the two members can mark that the cards were **handed over** (and undo it); both see it and who marked it.
- Before the hand-over, either member can **cancel** the trade (with a confirmation). The owner's card goes back on the table as a new card with no offers; the offers closed on accepting stay closed; albums are not touched; the other member is notified and the log shows the trade as cancelled. A handed-over trade cannot be cancelled (undo the hand-over first).

## 7. Wanted cards

- Each user keeps a list of the **codes they are looking for**.
- Everyone sees the **aggregated list** (e.g. *"F7 — wanted by 2"*), without knowing who wants it.

## 7b. My album (private)

- Each user keeps a **private record of the cards they own** and how many copies, typed by hand.
- Nobody else sees it, not even aggregated.
- Albums change when the cards **change hands**, not when a trade is accepted. Accepting is a promise: until the trade is marked as handed over, the cards you give are *comprometidas* and the ones you receive *en camino* (shown in the album, with filters; not counted). Marking the hand-over updates both albums in one transaction: each card given takes one copy off (never below 1, since the copy pasted in the album stays), each card received adds one; unmarking applies it backwards. Members without an album are left alone. *Trato hecho* says what changed.
- **Soft warnings** (never blocks, only with an album): publishing or offering a card that is still on its way, or more copies than you can spare (copies minus the pasted one, the committed and the ones already on the table).
- The album shows every card of the collection; missing ones are empty slots. Filters: all, missing, repeats.
- *Registrar sobre*: type the codes of a pack (up to 10 at once) and save them together; each one says whether it is new or a repeat.
- Once the album has at least one card, each card on the board that is not yours says *La tienes* or *Te falta* (only you see it), and the board's *Me faltan* filter shows the cards missing from the album instead of the wanted list.
- Tapping a card sets its copies (0 removes it). A card with repeats links to *Publicar carta* with the code filled in.

## 8. Notifications (later phase)

- Out of the initial scope. Candidate: a Telegram channel or bot.
- Architecture requirement: every relevant action (listing, offer, counter-offer, acceptance, cancellation) emits a persisted **domain event**, so adding a notification channel means plugging in a consumer without touching business logic.

## 9. Out of scope (for now)

- Sticker photos.
- Statistics.
- Chat or text messages.
- Checking that users own the cards they offer.
