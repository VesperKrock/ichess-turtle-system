begin;
set local lock_timeout = '3s';

alter table extra_8x8_online.rooms
  drop constraint rooms_variant_code_check,
  add constraint rooms_variant_code_check check (
    state->>'roomCode' = code
    and coalesce(state->>'variantId' in ('three-check', 'king-of-the-hill', 'chess960', 'duck-chess', 'atomic'), false)
    and (state->>'variantId' <> 'chess960' or coalesce(
      state#>>'{engine,setup,mode}' in ('fixed-king', 'full-960')
      and jsonb_typeof(state#>'{engine,setup,id}') = 'number'
      and jsonb_typeof(state#>'{engine,setup,fen}') = 'string',
      false
    ))
    and (state->>'variantId' <> 'duck-chess' or coalesce(
      state#>>'{engine,variantId}' = 'duck-chess'
      and state#>>'{engine,phase}' = 'piece-move'
      and jsonb_typeof(state#>'{engine,fen}') = 'string'
      and (jsonb_typeof(state#>'{engine,duck}') = 'null' or state#>>'{engine,duck}' ~ '^[a-h][1-8]$'),
      false
    ))
    and (state->>'variantId' <> 'atomic' or coalesce(
      state#>>'{engine,variantId}' = 'atomic'
      and jsonb_typeof(state#>'{engine,fen}') = 'string'
      and jsonb_typeof(state#>'{engine,moves}') = 'array',
      false
    ))
  ) not valid;

commit;

alter table extra_8x8_online.rooms validate constraint rooms_variant_code_check;
