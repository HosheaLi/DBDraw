package com.dbdraw.sample;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;

/**
 * 命名边界 *&#47; &lt;T&gt; &amp;
 * &#64;param 不是标签
 */
@TableName("naming_edges")
public class NamingEdges {
    @TableId(value = "id", type = IdType.AUTO)
    private Integer id;

    public Integer getId() {
        return id;
    }

    public void setId(Integer id) {
        this.id = id;
    }

    /**
     * 关键字 *&#47; &lt;T&gt; &amp;
     */
    @TableField("class")
    private String class_;

    public String getClass_() {
        return class_;
    }

    public void setClass_(String class_) {
        this.class_ = class_;
    }

    @TableField("2fa")
    private Boolean _2fa;

    public Boolean get_2fa() {
        return _2fa;
    }

    public void set_2fa(Boolean _2fa) {
        this._2fa = _2fa;
    }

    @TableField("getClass")
    private String getClass_;

    public String getGetClass_() {
        return getClass_;
    }

    public void setGetClass_(String getClass_) {
        this.getClass_ = getClass_;
    }

    @TableField("serialVersionUID")
    private Long serialVersionUID_;

    public Long getSerialVersionUID_() {
        return serialVersionUID_;
    }

    public void setSerialVersionUID_(Long serialVersionUID_) {
        this.serialVersionUID_ = serialVersionUID_;
    }

    @TableField("user_id")
    private Integer userId;

    public Integer getUserId() {
        return userId;
    }

    public void setUserId(Integer userId) {
        this.userId = userId;
    }

    @TableField("订单")
    private String field;

    public String getField() {
        return field;
    }

    public void setField(String field) {
        this.field = field;
    }

    @TableField("record")
    private String record_;

    public String getRecord_() {
        return record_;
    }

    public void setRecord_(String record_) {
        this.record_ = record_;
    }
}
