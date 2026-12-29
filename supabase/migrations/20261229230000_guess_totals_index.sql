-- Create-only: one index on game_results, so that the totals of all guesses are counted from it and not from the
-- whole table. No row, column, view, function or access rule is changed.
--
-- Run it by itself, outside a transaction. CONCURRENTLY lets players save their games while it is built.
-- If it stops halfway, it leaves an index marked invalid, which has to be dropped before the next try.
create index concurrently idx_results_guess_count on public.game_results (guess_count, won);
