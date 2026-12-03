<?php

namespace App\Http\Controllers;

use App\Models\MailMessage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class NotificationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = MailMessage::latest('id');
        if ($channel = $request->query('channel')) {
            $query->where('channel', $channel);
        }

        return response()->json(['data' => $query->limit(100)->get()]);
    }
}
