<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Sequence extends Model
{
    protected $fillable = [
        'code',
        'prefix',
        'padding',
        'number_next',
        'number_increment',
    ];
}
