# Calendar and booking

One calendar for everything at DDA: concerts, workshops, lectures, listening sessions and
residencies. Write an event once in the admin panel and it appears in four places: its own page
(/events/<name>/), the event list (/events/), the calendar (/calendar/) and the calendar feed
(/events/calendar.ics, which people can subscribe to in Google, Apple or Outlook calendars).

## Pages

- **/events/** — upcoming events with "Reserve a seat" / "Buy tickets" and places left; past events below.
- **/events/<name>/** — the event page, with the ticket form and "Add to Google Calendar".
- **/calendar/** — month view. Each day shows events, whether the studio is free, and listening
  session times. Pick a day to buy tickets, book the studio, apply for a residency or join a session.
- **/book/** — the booking form: studio days, residency (on request) and listening sessions.
- **/events/archive/** — the old events page from Pika, kept as an archive.

## In the admin panel

- **Events** — title, start and end (Riga time), type (concert, workshop, lecture, listening session,
  residency, open day), place, picture, short description (list and calendar) and full text.
  Tickets: *No booking*, *Free — reserve a seat*, or *Paid tickets* with a price and number of places.
  "Uses the DDA studio" keeps the studio from being booked that day.
- **Site settings → Booking settings** — what can be booked and the prices (studio €200/day,
  residency on request, listening sessions €15/person), rooms (dorm beds €35/day, private rooms
  €60/day, and how many there are), listening-session times and days, closed dates, test mode.
- **/admin/bookings.html** — every ticket and booking: approve or decline residency requests (the
  guest gets an email with a payment link), mark bank transfers as paid, cancel, and a guest list per
  event with check-in. Download as CSV.

## How payment works

- Free reservations are confirmed at once.
- Paid tickets, studio days and listening sessions: pay with a bank link or card through Montonio
  (same account as the shop), or by bank transfer (the place is held for 7 days).
- Residencies: the guest sends a request; nothing is paid. When you approve it, the guest gets a
  payment link by email. The dates stay held while the request is open.
- While someone is paying online, their places are held for 30 minutes.
- Prices and free places are always checked again on the server before anyone pays.
- Bookings are kept privately in R2 (folder `bookings/`), like shop orders.
