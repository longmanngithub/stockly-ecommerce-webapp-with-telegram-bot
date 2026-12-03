<?php

namespace App\Services;

use App\Models\Sequence;
use Illuminate\Support\Facades\DB;

final class SequenceService
{
    public function nextByCode(string $code = 'sale.order'): string
    {
        return DB::transaction(function () use ($code): string {
            $seq = Sequence::where('code', $code)->lockForUpdate()->first();
            if (!$seq) {
                $seq = Sequence::create([
                    'code' => $code,
                    'prefix' => 'SO',
                    'padding' => 5,
                    'number_next' => 1,
                    'number_increment' => 1,
                ]);
            }

            $number = $seq->number_next;
            $seq->number_next = $number + $seq->number_increment;
            $seq->save();

            return $seq->prefix . str_pad((string) $number, $seq->padding, '0', STR_PAD_LEFT);
        });
    }
}
