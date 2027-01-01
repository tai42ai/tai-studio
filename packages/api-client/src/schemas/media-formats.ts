/** The media formats: the formats, the conversions between them, and the places with their lines. */
import type { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

/** One format a line may name: its media type, the label a person reads and its kind of media. */
export const mediaFormat = openapi.mediaFormat;
export type MediaFormat = z.infer<typeof mediaFormat>;

export const mediaFormatList = openapi.mediaFormatListView;
export type MediaFormatList = z.infer<typeof mediaFormatList>;

/**
 * One conversion. `owner` is null for one for everyone; `loaded` says that its tool is
 * registered in the deployment, `in_reach` that the tool is in the caller's reach.
 */
export const mediaConversion = openapi.mediaConversion;
export type MediaConversion = z.infer<typeof mediaConversion>;

/** The conversions for everyone and the caller's own. */
export const mediaConversionList = openapi.mediaConversionListView;
export type MediaConversionList = z.infer<typeof mediaConversionList>;

/**
 * The body that declares a conversion; `file_argument` is needed only for a tool with several
 * arguments that can take the file.
 */
export const mediaConversionDeclare = openapi.mediaConversionDeclare;
export type MediaConversionDeclare = z.input<typeof mediaConversionDeclare>;

export const mediaConversionRemoved = openapi.mediaConversionRemoved;

/** One pair of formats set on a place; it names no tool. */
export const conversionLine = openapi.conversionLine;
export type ConversionLine = z.infer<typeof conversionLine>;

/**
 * A place's line as it is read: `tool` is the default that counts for the place's owner, null
 * where the pair has no conversion; `loaded` says that this tool is registered.
 */
export const conversionPlaceLine = openapi.conversionPlaceLine;
export type ConversionPlaceLine = z.infer<typeof conversionPlaceLine>;

/**
 * One place that hands files on, with its lines. `editable` says that the caller may set them;
 * `target` is what a route hands its files to, null for the other kinds.
 */
export const conversionPlace = openapi.conversionPlace;
export type ConversionPlace = z.infer<typeof conversionPlace>;

/** The places the caller may read. */
export const conversionPlaceList = openapi.conversionPlaceListView;
export type ConversionPlaceList = z.infer<typeof conversionPlaceList>;

/** The body that sets a place's lines, all of them; an empty list takes them away. */
export const placeConversionsBody = openapi.placeConversionsBody;
export type PlaceConversionsBody = z.input<typeof placeConversionsBody>;
