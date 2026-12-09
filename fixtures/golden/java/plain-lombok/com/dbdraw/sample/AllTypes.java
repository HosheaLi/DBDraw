package com.dbdraw.sample;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.Year;
import lombok.Data;

/**
 * 全类型覆盖
 */
@Data
public class AllTypes {
    private Long id;

    private Boolean booleanCol;

    private Integer tinyintCol;

    private Integer smallintCol;

    private Integer mediumintCol;

    private Integer intCol;

    private BigInteger bigintCol;

    private BigDecimal decimalCol;

    private Float floatCol;

    private Double doubleCol;

    private Boolean bit1Col;

    private byte[] bit8Col;

    private String charCol;

    private String varcharCol;

    private byte[] binaryCol;

    private byte[] varbinaryCol;

    private String tinytextCol;

    private String textCol;

    private String mediumtextCol;

    private String longtextCol;

    private byte[] tinyblobCol;

    private byte[] blobCol;

    private byte[] mediumblobCol;

    private byte[] longblobCol;

    private LocalDate dateCol;

    private LocalDateTime datetimeCol;

    private LocalDateTime timestampCol;

    private LocalTime timeCol;

    private Year yearCol;

    private String enumCol;

    private String setCol;

    private String jsonCol;

    private byte[] geometryCol;
}
