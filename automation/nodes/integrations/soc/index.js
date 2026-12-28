/* الأتمتة — عُقد السوشيال ميديا (automation/nodes/integrations/soc/)
 سجل المجموعة: NODES مصفوفة العُقد، و SECRETS المفاتيح اللي العُقد دي محتاجاها.
 loader في nodes/index.js بيسحب المجلد ده تلقائيًا.
 */
import facebookVideo from './facebook-video.js';
import facebookComment from './facebook-comment.js';
import instagramStory from './instagram-story.js';
import instagramCarousel from './instagram-carousel.js';
import instagramComment from './instagram-comment.js';
import xMedia from './x-media.js';
import xThread from './x-thread.js';
import linkedinComment from './linkedin-comment.js';
import youtubeComment from './youtube-comment.js';
import youtubePlaylist from './youtube-playlist.js';
import tiktokStatus from './tiktok-status.js';
import pinterest from './pinterest.js';
import reddit from './reddit.js';
import threads from './threads.js';
import bluesky from './bluesky.js';
import mastodon from './mastodon.js';
import snapchat from './snapchat.js';
import twitch from './twitch.js';
import vimeo from './vimeo.js';

export const NODES = [
 facebookVideo, facebookComment,
 instagramStory, instagramCarousel, instagramComment,
 xMedia, xThread,
 linkedinComment,
 youtubeComment, youtubePlaylist,
 tiktokStatus,
 pinterest, reddit, threads, bluesky, mastodon,
 snapchat, twitch, vimeo
];

export const SECRETS = [
 { key: 'facebookToken', label: 'توكن صفحة فيسبوك', usedBy: ['facebook-video', 'facebook-comment', 'messenger'], help: 'Page access token.' },
 { key: 'instagramToken', label: 'توكن إنستجرام', usedBy: ['instagram-story', 'instagram-carousel', 'instagram-comment'], help: 'اختياري — لو فاضي بيستخدم facebookToken.' },
 { key: 'xToken', label: 'توكن X', usedBy: ['x-media', 'x-thread'], help: 'OAuth 2.0 بصلاحية tweet.write و media.write.' },
 { key: 'linkedinToken', label: 'توكن لينكدإن', usedBy: ['linkedin-comment'], help: 'بصلاحية w_member_social.' },
 { key: 'googleToken', label: 'توكن Google', usedBy: ['youtube-comment', 'youtube-playlist'], help: 'لازم يكون معاه youtube.force-ssl.' },
 { key: 'tiktokToken', label: 'توكن تيك توك', usedBy: ['tiktok-status'], help: 'بصلاحية video.publish.' },
 { key: 'pinterestToken', label: 'توكن Pinterest', usedBy: ['pinterest'], help: 'بصلاحية pins:write.' },
 { key: 'redditToken', label: 'توكن Reddit', usedBy: ['reddit'], help: 'OAuth بصلاحية submit.' },
 { key: 'threadsToken', label: 'توكن Threads', usedBy: ['threads'], help: 'بصلاحية threads_content_publish.' },
 { key: 'blueskyHandle', label: 'حساب Bluesky', usedBy: ['bluesky'], help: 'مثال: name.bsky.social' },
 { key: 'blueskyPassword', label: 'كلمة سر تطبيق Bluesky', usedBy: ['bluesky'], help: 'App password مش كلمة سر الحساب.' },
 { key: 'mastodonToken', label: 'توكن Mastodon', usedBy: ['mastodon'], help: 'بصلاحية write:statuses.' },
 { key: 'mastodonBaseUrl', label: 'سيرفر Mastodon', usedBy: ['mastodon'], help: 'اختياري — لو مش حاطه في العقدة.' },
 { key: 'snapchatToken', label: 'توكن Snapchat', usedBy: ['snapchat'], help: 'Marketing API token.' },
 { key: 'twitchClientId', label: 'Twitch Client ID', usedBy: ['twitch'] },
 { key: 'twitchToken', label: 'توكن Twitch', usedBy: ['twitch'], help: 'User access token (مش app token).' },
 { key: 'vimeoToken', label: 'توكن Vimeo', usedBy: ['vimeo'], help: 'بصلاحية upload و edit.' }
];

export default NODES;
