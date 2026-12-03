<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class MailMessage extends Model
{
    protected $fillable = [
        'model',
        'res_id',
        'channel',
        'recipient',
        'subject',
        'body',
        'status',
    ];
}
