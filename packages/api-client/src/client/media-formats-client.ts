/** The media formats sub-client: the formats, the two lists of conversions and the places' lines. */
import { apiRoutes, buildPath } from '../generated/api-routes';
import {
  type ConversionLine,
  conversionPlace,
  conversionPlaceList,
  mediaConversion,
  type MediaConversionDeclare,
  mediaConversionList,
  mediaConversionRemoved,
  mediaFormatList,
  type PlaceConversionsBody,
} from '../schemas/media-formats';
import type { Transport } from './transport';

export function mediaFormatsClient(t: Transport) {
  const { req } = t;
  return {
    listMediaFormats: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_media_formats.path, mediaFormatList, { signal }),
    listMediaConversions: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_media_formats_conversions.path, mediaConversionList, { signal }),
    listConversionPlaces: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_media_formats_places.path, conversionPlaceList, { signal }),
    // The list for everyone: an administrator's to write.
    declareMediaConversion: (body: MediaConversionDeclare) =>
      req(apiRoutes.post_api_media_formats_conversions.path, mediaConversion, {
        method: 'POST',
        body,
      }),
    setDefaultMediaConversion: ({ from_format, to_format }: ConversionLine, tool: string) =>
      req(
        buildPath(apiRoutes.put_api_media_formats_conversions_from_format_to_format_default.path, {
          from_format,
          to_format,
        }),
        mediaConversion,
        { method: 'PUT', body: { tool } },
      ),
    removeMediaConversion: ({ from_format, to_format }: ConversionLine, tool: string) =>
      req(
        buildPath(apiRoutes.delete_api_media_formats_conversions_from_format_to_format_tool.path, {
          from_format,
          to_format,
          tool,
        }),
        mediaConversionRemoved,
        { method: 'DELETE' },
      ),
    // The caller's own list.
    declareMyMediaConversion: (body: MediaConversionDeclare) =>
      req(apiRoutes.post_api_media_formats_my_conversions.path, mediaConversion, {
        method: 'POST',
        body,
      }),
    setMyDefaultMediaConversion: ({ from_format, to_format }: ConversionLine, tool: string) =>
      req(
        buildPath(
          apiRoutes.put_api_media_formats_my_conversions_from_format_to_format_default.path,
          { from_format, to_format },
        ),
        mediaConversion,
        { method: 'PUT', body: { tool } },
      ),
    removeMyMediaConversion: ({ from_format, to_format }: ConversionLine, tool: string) =>
      req(
        buildPath(
          apiRoutes.delete_api_media_formats_my_conversions_from_format_to_format_tool.path,
          { from_format, to_format, tool },
        ),
        mediaConversionRemoved,
        { method: 'DELETE' },
      ),
    setPlaceConversions: (kind: string, name: string, body: PlaceConversionsBody) =>
      req(
        buildPath(apiRoutes.put_api_media_formats_places_kind_name.path, { kind, name }),
        conversionPlace,
        { method: 'PUT', body },
      ),
  };
}
