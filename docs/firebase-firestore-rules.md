# Firebase Firestore Rules Draft

This draft is for Online backend development only. Do not deploy it as production rules without review.

The first backend phases use anonymous `clientId` values, not Firebase Auth. That is convenient for classroom room codes, but it is not strong identity. Production testing should tighten these rules, add abuse limits, and review every write path.

## Development Draft

```text
rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {
    function isSixDigitRoomCode(roomCode) {
      return roomCode.matches('^[0-9]{6}$');
    }

    function isRoomPlayer(room) {
      return request.resource.data.clientId == room.data.whiteClientId ||
        request.resource.data.clientId == room.data.blackClientId;
    }

    match /rooms/{roomCode} {
      allow read: if isSixDigitRoomCode(roomCode);

      // Dev-only create/update shape. Tighten before public tests.
      allow create: if isSixDigitRoomCode(roomCode) &&
        request.resource.data.roomCode == roomCode &&
        request.resource.data.status in ['waiting', 'active'];

      allow update: if isSixDigitRoomCode(roomCode) &&
        resource.data.roomCode == roomCode;

      allow delete: if false;

      match /moves/{moveId} {
        allow read: if isSixDigitRoomCode(roomCode);

        // Dev-only append. Later phases should enforce turn, seat, ply, and immutable move fields.
        allow create: if isSixDigitRoomCode(roomCode) &&
          exists(/databases/$(database)/documents/rooms/$(roomCode)) &&
          request.resource.data.roomCode == roomCode;

        allow update, delete: if false;
      }
    }
  }
}
```

## TODO Before Public Testing

- Require writes to include a `clientId` that matches `whiteClientId` or `blackClientId`.
- Reject room updates from clients that are not seated in the room.
- Reject move writes from the wrong side to move.
- Enforce monotonic `ply` / `moveCount`.
- Reject edits to old moves.
- Add TTL/cleanup strategy for abandoned rooms.
- Consider Firebase Auth anonymous sign-in if localStorage `clientId` is too weak.
