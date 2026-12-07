import { NextResponse } from 'next/server';
import { saveNotificationToDb, saveContactSubmissionToDb } from '@/lib/db';

export async function POST(request) {
  try {
    const body = await request.json();
    const email = (body?.email || '').trim().toLowerCase();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { success: false, error: 'Please enter a valid email address.' },
        { status: 400 }
      );
    }

    await saveContactSubmissionToDb({
      name: 'Newsletter Subscriber',
      email,
      subject: '[newsletter] Reader Digest Subscription',
      message: `Subscribed to Avora Library reader updates from ${body?.source || 'footer'}.`
    });

    await saveNotificationToDb({
      userEmail: email,
      title: 'Newsletter Subscription Confirmed',
      message: `${email} subscribed to Avora Library weekly reading highlights.`,
      type: 'newsletter',
      recipientEmail: email
    });

    return NextResponse.json({
      success: true,
      message: 'Subscribed to Avora Reader Digest!'
    });
  } catch (error) {
    console.error('API /api/newsletter POST error:', error);
    return NextResponse.json(
      { success: false, error: 'Could not subscribe at this moment.' },
      { status: 500 }
    );
  }
}
